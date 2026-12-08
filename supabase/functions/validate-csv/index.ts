// Follow this setup guide to integrate the Deno runtime into your project:
// https://deno.land/manual/getting_started/setup_your_environment
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

console.log('CSV Validation Function Started')

interface CsvRow {
  id: string
  values: string[]
}

interface ParsedCsv {
  headers: string[]
  rows: CsvRow[]
  rowColumnCounts: number[]
}

function resolveSecretKey(): { primary: string; allSecrets: Set<string> } {
  const allSecrets = new Set<string>()
  const legacyServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (legacyServiceKey) allSecrets.add(legacyServiceKey)

  let preferred = ''
  const secretKeysRaw = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (secretKeysRaw) {
    try {
      const parsed = JSON.parse(secretKeysRaw) as Record<string, string>
      for (const val of Object.values(parsed)) {
        if (typeof val === 'string' && val.trim()) allSecrets.add(val.trim())
      }
      if (typeof parsed.default === 'string' && parsed.default.trim()) {
        preferred = parsed.default.trim()
      } else {
        const first = Object.values(parsed).find((v) => typeof v === 'string' && v.trim().length > 0)
        if (first) preferred = first.trim()
      }
    } catch {
      // Ignore malformed JSON and fall back to SUPABASE_SERVICE_ROLE_KEY
    }
  }

  const primary = preferred || legacyServiceKey || ''
  return { primary, allSecrets }
}

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' },
    status,
  })
}

serve(async (req) => {
  if (req.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method not allowed' }, 405)
  }

  try {
    const body = await req.json()
    const submissionId = typeof body?.submissionId === 'string' ? body.submissionId.trim() : ''
    const submissionType = body?.submissionType === 'practice' ? 'practice' : 'competition'
    const force = body?.force === true

    if (!submissionId) {
      return jsonResponse({ success: false, error: 'Missing submissionId' }, 400)
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const { primary: supabaseServiceKey, allSecrets } = resolveSecretKey()
    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Missing Supabase environment configuration')
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    // Authorize caller (either internal service/secret key or authenticated owner/team-member/admin)
    const apiKeyHeader = req.headers.get('apikey')?.trim() ?? ''
    const authHeader = req.headers.get('authorization')?.trim() ?? ''
    const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : ''

    const isServiceCaller =
      (apiKeyHeader !== '' && allSecrets.has(apiKeyHeader)) ||
      (bearerToken !== '' && allSecrets.has(bearerToken))

    let callerUserId: string | null = null
    let callerIsAdmin = false

    if (!isServiceCaller) {
      if (!bearerToken) {
        return jsonResponse({ success: false, error: 'Unauthorized' }, 401)
      }
      const { data: authData, error: authError } = await supabase.auth.getUser(bearerToken)
      if (authError || !authData?.user) {
        return jsonResponse({ success: false, error: 'Unauthorized' }, 401)
      }
      callerUserId = authData.user.id
      const { data: profile } = await supabase
        .from('users')
        .select('role')
        .eq('id', callerUserId)
        .maybeSingle()
      callerIsAdmin = profile?.role === 'admin'
    }

    // -----------------------------------------------------------------------
    // Branch: Practice submission
    // -----------------------------------------------------------------------
    if (submissionType === 'practice') {
      const { data: submission, error: submissionError } = await supabase
        .from('practice_submissions')
        .select(`*, problem:practice_problems(*)`)
        .eq('id', submissionId)
        .single()

      if (submissionError || !submission) {
        throw new Error(`Failed to fetch practice submission: ${submissionError?.message ?? 'Not found'}`)
      }

      if (!isServiceCaller && !callerIsAdmin && submission.user_id !== callerUserId) {
        return jsonResponse({ success: false, error: 'Forbidden' }, 403)
      }

      if (submission.validation_status !== 'pending' && !(force && (isServiceCaller || callerIsAdmin))) {
        return jsonResponse(
          {
            success: submission.validation_status === 'valid',
            score: submission.score,
            alreadyProcessed: true,
          },
          200
        )
      }

      const { data: submissionFile, error: fileError } = await supabase.storage
        .from('submissions')
        .download(submission.file_path)

      if (fileError || !submissionFile) {
        throw new Error(`Failed to download submission: ${fileError?.message ?? 'Empty file'}`)
      }

      const { data: answerKey, error: answerKeyError } = await supabase
        .from('practice_test_datasets')
        .select('file_path')
        .eq('problem_id', submission.problem_id)
        .single()

      if (answerKeyError || !answerKey) {
        throw new Error(`Practice answer key not found: ${answerKeyError?.message ?? 'Missing'}`)
      }

      const { data: answerFile, error: answerFileError } = await supabase.storage
        .from('answer-keys')
        .download(answerKey.file_path)

      if (answerFileError || !answerFile) {
        throw new Error(`Failed to download answer key: ${answerFileError?.message ?? 'Empty file'}`)
      }

      const scoringMetric = submission.problem?.scoring_metric || 'f1_score'
      const parsedSubmission = parseCSV(await submissionFile.text())
      const parsedAnswer = parseCSV(await answerFile.text())

      const validation = validateCSV(parsedSubmission, parsedAnswer, scoringMetric)

      if (!validation.valid) {
        const { error: updateErr } = await supabase
          .from('practice_submissions')
          .update({
            validation_status: 'invalid',
            validation_errors: validation.errors,
            processed_at: new Date().toISOString(),
          })
          .eq('id', submissionId)

        if (updateErr) {
          throw new Error(`Failed to update invalid practice submission: ${updateErr.message}`)
        }

        return jsonResponse({ success: false, errors: validation.errors }, 400)
      }

      const score = calculateScore(parsedSubmission, parsedAnswer, scoringMetric)
      if (!Number.isFinite(score)) {
        throw new Error('Calculated score is not finite')
      }

      const { error: updateErr } = await supabase
        .from('practice_submissions')
        .update({
          validation_status: 'valid',
          validation_errors: null,
          score,
          processed_at: new Date().toISOString(),
        })
        .eq('id', submissionId)

      if (updateErr) {
        throw new Error(`Failed to save practice score: ${updateErr.message}`)
      }

      return jsonResponse({ success: true, score }, 200)
    }

    // -----------------------------------------------------------------------
    // Branch: Competition submission
    // -----------------------------------------------------------------------
    const { data: submission, error: submissionError } = await supabase
      .from('submissions')
      .select(`*, competition:competitions(*)`)
      .eq('id', submissionId)
      .single()

    if (submissionError || !submission) {
      throw new Error(`Failed to fetch submission: ${submissionError?.message ?? 'Not found'}`)
    }

    if (!isServiceCaller && !callerIsAdmin) {
      let authorized = submission.user_id === callerUserId || submission.submitted_by === callerUserId
      if (!authorized && submission.team_id && callerUserId) {
        const { data: membership } = await supabase
          .from('team_members')
          .select('id')
          .eq('team_id', submission.team_id)
          .eq('user_id', callerUserId)
          .maybeSingle()
        authorized = !!membership
      }
      if (!authorized) {
        return jsonResponse({ success: false, error: 'Forbidden' }, 403)
      }
    }

    if (submission.validation_status !== 'pending' && !(force && (isServiceCaller || callerIsAdmin))) {
      return jsonResponse(
        {
          success: submission.validation_status === 'valid',
          score: submission.score,
          alreadyProcessed: true,
        },
        200
      )
    }

    const { data: submissionFile, error: fileError } = await supabase.storage
      .from('submissions')
      .download(submission.file_path)

    if (fileError || !submissionFile) {
      throw new Error(`Failed to download submission: ${fileError?.message ?? 'Empty file'}`)
    }

    const { data: answerKey, error: answerKeyError } = await supabase
      .from('test_datasets')
      .select('file_path')
      .eq('competition_id', submission.competition_id)
      .eq('phase', submission.phase)
      .single()

    if (answerKeyError || !answerKey) {
      throw new Error(`Answer key not found: ${answerKeyError?.message ?? 'Missing'}`)
    }

    const { data: answerFile, error: answerFileError } = await supabase.storage
      .from('answer-keys')
      .download(answerKey.file_path)

    if (answerFileError || !answerFile) {
      throw new Error(`Failed to download answer key: ${answerFileError?.message ?? 'Empty file'}`)
    }

    const scoringMetric = submission.competition?.scoring_metric || 'f1_score'
    const parsedSubmission = parseCSV(await submissionFile.text())
    const parsedAnswer = parseCSV(await answerFile.text())

    const validation = validateCSV(parsedSubmission, parsedAnswer, scoringMetric)

    if (!validation.valid) {
      const { error: updateErr } = await supabase
        .from('submissions')
        .update({
          validation_status: 'invalid',
          validation_errors: validation.errors,
          processed_at: new Date().toISOString(),
        })
        .eq('id', submissionId)

      if (updateErr) {
        throw new Error(`Failed to update invalid submission: ${updateErr.message}`)
      }

      return jsonResponse({ success: false, errors: validation.errors }, 400)
    }

    const score = calculateScore(parsedSubmission, parsedAnswer, scoringMetric)
    if (!Number.isFinite(score)) {
      throw new Error('Calculated score is not finite')
    }

    const { error: updateErr } = await supabase
      .from('submissions')
      .update({
        validation_status: 'valid',
        validation_errors: null,
        score,
        processed_at: new Date().toISOString(),
      })
      .eq('id', submissionId)

    if (updateErr) {
      throw new Error(`Failed to save submission score: ${updateErr.message}`)
    }

    return jsonResponse({ success: true, score }, 200)
  } catch (error) {
    console.error('Error:', error)
    const message = error instanceof Error ? error.message : 'Unknown error'
    return jsonResponse({ success: false, error: message }, 500)
  }
})

// RFC-4180-compatible line splitter for CSV rows (handles quoted fields and escaped quotes)
function splitCsvLine(line: string): string[] {
  const fields: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(cur.trim())
      cur = ''
    } else {
      cur += ch
    }
  }
  fields.push(cur.trim())
  return fields
}

function parseCSV(rawText: string): ParsedCsv {
  const text = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  if (!text) {
    return { headers: [], rows: [], rowColumnCounts: [] }
  }

  const lines = text.split('\n')
  const headers = splitCsvLine(lines[0]).map((h) => h.trim())
  const rows: CsvRow[] = []
  const rowColumnCounts: number[] = []

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    const cols = splitCsvLine(line)
    rowColumnCounts.push(cols.length)
    rows.push({
      id: cols[0] ?? '',
      values: cols.slice(1),
    })
  }

  return { headers, rows, rowColumnCounts }
}

function headersMatchExpected(submissionHeaders: string[], expectedHeaders: string[]): boolean {
  if (expectedHeaders.length < 2 || submissionHeaders.length !== expectedHeaders.length) {
    return false
  }
  const sub = submissionHeaders.map((h) => h.trim().toLowerCase())
  const exp = expectedHeaders.map((h) => h.trim().toLowerCase())

  const exactMatch = sub.every((h, idx) => h === exp[idx])
  if (exactMatch) return true

  // Backward-compatible 2-column alias: accept `id,prediction` when answer key has 2 columns
  if (exp.length === 2 && sub[0] === 'id' && sub[1] === 'prediction') {
    return true
  }

  return false
}

// Validate CSV submission against the dataset's answer key schema
function validateCSV(
  parsedSubmission: ParsedCsv,
  parsedAnswer: ParsedCsv,
  scoringMetric: string
): { valid: boolean; errors: string[] } {
  const MAX_ERRORS = 20
  const errors: string[] = []
  let totalErrors = 0

  const addError = (msg: string) => {
    
    totalErrors++
    if (errors.length < MAX_ERRORS) {
      errors.push(msg)
    }
  }

  const expectedHeaders = parsedAnswer.headers
  const expectedCols = expectedHeaders.length
  const targetCols = Math.max(1, expectedCols - 1)

  if (!headersMatchExpected(parsedSubmission.headers, expectedHeaders)) {
    const expectedLabel =
      expectedCols === 2 && (expectedHeaders[0].toLowerCase() !== 'id' || expectedHeaders[1].toLowerCase() !== 'prediction')
        ? `"${expectedHeaders.join(',')}" (or "id,prediction")`
        : `"${expectedHeaders.join(',')}"`
    addError(`Invalid header: expected ${expectedLabel}, got "${parsedSubmission.headers.join(',')}"`)
  }

  const badColIdx = parsedSubmission.rowColumnCounts.findIndex((c) => c !== expectedCols)
  if (badColIdx !== -1) {
    addError(`Row ${badColIdx + 2} has ${parsedSubmission.rowColumnCounts[badColIdx]} columns; expected ${expectedCols}`)
  }

  const submission = parsedSubmission.rows
  const answer = parsedAnswer.rows

  // Check row count
  if (submission.length !== answer.length) {
    addError(`Row count mismatch: expected ${answer.length}, got ${submission.length}`)
  }

  // Build ID sets
  const submissionIds = new Set(submission.map((row) => row.id))
  const answerIds = new Set(answer.map((row) => row.id))

  // Check for missing IDs
  for (const id of answerIds) {
    if (!submissionIds.has(id)) {
      addError(`Missing ID: ${id}`)
    }
  }

  // Check for unexpected/extra IDs
  for (const id of submissionIds) {
    if (id && !answerIds.has(id)) {
      addError(`Unexpected ID: ${id}`)
    }
  }

  // Check for duplicate IDs
  if (submissionIds.size !== submission.length) {
    addError('Duplicate IDs found')
  }

  // Check for empty values across all target columns
  for (const row of submission) {
    if (!row.id || row.values.length < targetCols || row.values.slice(0, targetCols).some((v) => !v)) {
      addError('CSV contains empty values')
      break
    }
  }

  // For regression metrics, ensure every target prediction is a valid finite number
  if (scoringMetric === 'mae' || scoringMetric === 'rmse') {
    outer: for (let i = 0; i < submission.length; i++) {
      const vals = submission[i].values.slice(0, targetCols)
      for (const v of vals) {
        if (v !== '' && !Number.isFinite(Number(v))) {
          addError(`Non-numeric prediction at row ${i + 2}: "${v}"`)
          break outer
        }
      }
    }
  }

  if (totalErrors > MAX_ERRORS) {
    const remaining = totalErrors - MAX_ERRORS
    errors.push(`...và còn ${remaining} lỗi khác`)
  }

  return {
    valid: totalErrors === 0,
    errors,
  }
}

interface SingleTargetRow {
  id: string
  value: string
}

// Main scoring function - computes metric per target column and averages across target columns
function calculateScore(
  parsedSubmission: ParsedCsv,
  parsedAnswer: ParsedCsv,
  metric: string
): number {
  const targetCols = Math.max(1, parsedAnswer.headers.length - 1)
  let totalScore = 0

  for (let colIdx = 0; colIdx < targetCols; colIdx++) {
    const subCol: SingleTargetRow[] = parsedSubmission.rows.map((r) => ({
      id: r.id,
      value: r.values[colIdx] ?? '',
    }))
    const ansCol: SingleTargetRow[] = parsedAnswer.rows.map((r) => ({
      id: r.id,
      value: r.values[colIdx] ?? '',
    }))
    const colScore = calculateColumnScore(subCol, ansCol, metric)
    if (!Number.isFinite(colScore)) return Number.NaN
    totalScore += colScore
  }

  return totalScore / targetCols
}

function calculateColumnScore(
  submission: SingleTargetRow[],
  answer: SingleTargetRow[],
  metric: string
): number {
  switch (metric) {
    case 'f1_score':
      return calculateF1Score(submission, answer)
    case 'accuracy':
      return calculateAccuracy(submission, answer)
    case 'precision':
      return calculatePrecision(submission, answer)
    case 'recall':
      return calculateRecall(submission, answer)
    case 'mae':
      return calculateMAE(submission, answer)
    case 'rmse':
      return calculateRMSE(submission, answer)
    default:
      console.warn(`Unknown metric: ${metric}, defaulting to F1 Score`)
      return calculateF1Score(submission, answer)
  }
}

// ============================================================================
// CLASSIFICATION METRICS
// ============================================================================

function buildConfusionStats(submission: SingleTargetRow[], answer: SingleTargetRow[]) {
  const answerMap = new Map(answer.map((row) => [row.id, row.value]))
  const submissionMap = new Map(submission.map((row) => [row.id, row.value]))
  const stats = new Map<string, { tp: number; fp: number; fn: number }>()

  const getStat = (label: string) => {
    let s = stats.get(label)
    if (!s) {
      s = { tp: 0, fp: 0, fn: 0 }
      stats.set(label, s)
    }
    return s
  }

  let correct = 0
  let total = 0

  for (const [id, trueLabel] of answerMap) {
    const predLabel = submissionMap.get(id)
    total++
    if (predLabel === trueLabel) {
      correct++
      getStat(trueLabel).tp++
    } else {
      getStat(trueLabel).fn++
      if (predLabel !== undefined) {
        getStat(predLabel).fp++
      }
    }
  }

  return { stats, correct, total }
}

// Calculate Accuracy
function calculateAccuracy(submission: SingleTargetRow[], answer: SingleTargetRow[]): number {
  const { correct, total } = buildConfusionStats(submission, answer)
  return total > 0 ? correct / total : 0
}

// Calculate Precision (Macro-averaged)
function calculatePrecision(submission: SingleTargetRow[], answer: SingleTargetRow[]): number {
  const { stats } = buildConfusionStats(submission, answer)
  let totalPrecision = 0
  let classCount = 0

  for (const { tp, fp } of stats.values()) {
    if (tp + fp > 0) {
      totalPrecision += tp / (tp + fp)
      classCount++
    }
  }

  return classCount > 0 ? totalPrecision / classCount : 0
}

// Calculate Recall (Macro-averaged)
function calculateRecall(submission: SingleTargetRow[], answer: SingleTargetRow[]): number {
  const { stats } = buildConfusionStats(submission, answer)
  let totalRecall = 0
  let classCount = 0

  for (const { tp, fn } of stats.values()) {
    if (tp + fn > 0) {
      totalRecall += tp / (tp + fn)
      classCount++
    }
  }

  return classCount > 0 ? totalRecall / classCount : 0
}

// Calculate F1 Score (Macro-averaged)
function calculateF1Score(submission: SingleTargetRow[], answer: SingleTargetRow[]): number {
  const { stats } = buildConfusionStats(submission, answer)
  let totalF1 = 0
  let classCount = 0

  for (const { tp, fp, fn } of stats.values()) {
    if (tp + fp + fn > 0) {
      const precision = tp + fp > 0 ? tp / (tp + fp) : 0
      const recall = tp + fn > 0 ? tp / (tp + fn) : 0
      const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0
      totalF1 += f1
      classCount++
    }
  }

  return classCount > 0 ? totalF1 / classCount : 0
}

// ============================================================================
// REGRESSION METRICS
// ============================================================================

// Calculate MAE (Mean Absolute Error)
function calculateMAE(submission: SingleTargetRow[], answer: SingleTargetRow[]): number {
  const answerMap = new Map(answer.map((row) => [row.id, Number(row.value)]))
  const submissionMap = new Map(submission.map((row) => [row.id, Number(row.value)]))

  let totalError = 0
  let count = 0

  for (const [id, trueValue] of answerMap) {
    const predValue = submissionMap.get(id)
    if (predValue !== undefined && Number.isFinite(predValue) && Number.isFinite(trueValue)) {
      totalError += Math.abs(trueValue - predValue)
      count++
    }
  }

  return count > 0 ? totalError / count : Number.NaN
}

// Calculate RMSE (Root Mean Squared Error)
function calculateRMSE(submission: SingleTargetRow[], answer: SingleTargetRow[]): number {
  const answerMap = new Map(answer.map((row) => [row.id, Number(row.value)]))
  const submissionMap = new Map(submission.map((row) => [row.id, Number(row.value)]))

  let totalSquaredError = 0
  let count = 0

  for (const [id, trueValue] of answerMap) {
    const predValue = submissionMap.get(id)
    if (predValue !== undefined && Number.isFinite(predValue) && Number.isFinite(trueValue)) {
      const error = trueValue - predValue
      totalSquaredError += error * error
      count++
    }
  }

  return count > 0 ? Math.sqrt(totalSquaredError / count) : Number.NaN
}
