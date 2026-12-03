// Quy tắc thuần xác định tệp riêng tư đã quét CLEAN có đủ điều kiện tải xuống hay không.
/** A clean original remains useful for manual consultation when mesh analysis fails. */
export function canDownloadPrivateSource(file: {
    upload_status: string;
    malware_scan_status: string;
    analysis_status: string;
}): boolean {
    return file.malware_scan_status === 'CLEAN' && (
        ['STORED', 'AVAILABLE'].includes(file.upload_status) ||
        (file.upload_status === 'REJECTED' && file.analysis_status === 'FAILED')
    );
}
