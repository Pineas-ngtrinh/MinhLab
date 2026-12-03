import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDownloadPrivateSource } from '../file-download';

test('clean originals can be downloaded after mesh analysis fails, without changing quote readiness', () => {
    assert.equal(canDownloadPrivateSource({ upload_status: 'REJECTED', malware_scan_status: 'CLEAN', analysis_status: 'FAILED' }), true);
    assert.equal(canDownloadPrivateSource({ upload_status: 'AVAILABLE', malware_scan_status: 'CLEAN', analysis_status: 'COMPLETE' }), true);
    assert.equal(canDownloadPrivateSource({ upload_status: 'AVAILABLE', malware_scan_status: 'CLEAN', analysis_status: 'MANUAL_REVIEW' }), true);
});

test('unscanned, infected, failed-scan and deleted files cannot be downloaded', () => {
    for (const scan of ['PENDING', 'INFECTED', 'FAILED']) {
        for (const status of ['STORED', 'AVAILABLE', 'REJECTED']) {
            assert.equal(canDownloadPrivateSource({ upload_status: status, malware_scan_status: scan, analysis_status: 'FAILED' }), false);
        }
    }
    for (const status of ['DELETED', 'PURGED', 'UPLOADING']) {
        assert.equal(canDownloadPrivateSource({ upload_status: status, malware_scan_status: 'CLEAN', analysis_status: 'FAILED' }), false);
    }
    assert.equal(canDownloadPrivateSource({ upload_status: 'REJECTED', malware_scan_status: 'CLEAN', analysis_status: 'COMPLETE' }), false);
});
