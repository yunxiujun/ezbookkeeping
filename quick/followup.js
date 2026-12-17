// A bare amount can answer only the immediately preceding question in this tab.
export function waitingForAmount(m, bookId, mode) {
    return !!(
        m?.state === 'failed' && m.needsAmount && !m.answered && !m.detached &&
        m.book === bookId && m.imageMode === 'scan' && mode === 'scan' && m.files.length === 1
    )
}

export function amountReply(m, text, bookId, mode, fileCount) {
    if (fileCount || !waitingForAmount(m, bookId, mode)) return false
    return /^(?:实付|实际付了|付了)?\s*[¥￥]?\s*\d{1,8}(?:\.\d{1,2})?\s*[元块]?$/.test(
        text.normalize('NFKC').trim(),
    )
}
