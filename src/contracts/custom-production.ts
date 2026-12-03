// Kiểu dữ liệu DTO cho dòng sản phẩm in theo tệp và từng mẻ in custom.
export interface CustomProductionItem {
    id: string;
    orderId: string;
    orderNumber: string;
    quantity: number;
    materialId: string;
    materialCode: string;
    technology: string;
    color: string;
    fileId?: string;
    fileHash?: string;
    fileReady: boolean;
    canDownloadFile?: boolean;
    reviewerId: string | null;
    packedAt: string | null;
    readyAt: string | null;
    assignedPackerId?: string | null;
    packedBy?: string | null;
    dispatchReadyBy?: string | null;
    assignmentVersion?: number;
    readyToProduce?: boolean;
    packingReady?: boolean;
    orderStatus: string;
    paymentStatus?: string;
    length: number;
    width: number;
    height: number;
}
export interface CustomBatch {
    id: string;
    itemId: string;
    printerId: string;
    holdId: string;
    status: string;
    quantity: number;
    good: number;
    failed: number;
    startAt: string;
    finishAt: string;
    actualStartAt: string | null;
    actualFinishAt: string | null;
    assignedOperatorId?: string | null;
    assignedQcId?: string | null;
    startedBy?: string | null;
    finishedBy?: string | null;
    assignmentVersion?: number;
    readyToProduce?: boolean;
    profileId: string;
    evidenceCode: string;
}
export interface CustomProductionView {
    items: CustomProductionItem[];
    batches: CustomBatch[];
}
export interface CustomBatchInput {
    itemId: string;
    profileId: string;
    quantity: number;
    durationMinutes: number;
    materialQuantity: number;
    startAt: string;
    evidenceCode: string;
    confirmed: boolean;
}
