// Thuật toán tính khung lịch máy in và thời gian thao tác thợ tránh chồng lịch giữa các mẻ.
import type { BatchResourceSchedule, ProductionJob, TechnicalCheck } from '../../contracts/production';

type Interval = { start: number; end: number };

const minutes = 60_000;

const terminal = new Set(['COMPLETED', 'FAILED', 'CANCELLED']);

const overlaps = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end;

const parse = (slot: { startAt: string; endAt: string }): Interval => ({ start: Date.parse(slot.startAt), end: Date.parse(slot.endAt) });

const output = (slot: Interval) => ({ startAt: new Date(slot.start).toISOString(), endAt: new Date(slot.end).toISOString() });

// Mỗi máy có lịch riêng; các máy dùng chung một thợ và một trạm hoàn thiện.
export class WorkshopCalendar {
    private operator: Interval[] = [];
    private finishing: Interval[] = [];
    private machines = new Map<string, Interval[]>();
    readonly blockers: string[] = [];

    constructor(jobs: ProductionJob[], private readonly planningStart: number) {
        // Không khóa xưởng vì mẻ cũ quá giờ dự kiến hay thiếu lịch nguồn lực: chỉ tham khảo các khoảng còn hiệu lực trong tương lai.
        for (const job of jobs.filter(job => !terminal.has(job.status))) {
            if (!job.resourceSchedule) continue;
            const schedule = job.resourceSchedule;
            const slots = [schedule.preparation, schedule.unloading, schedule.finishing].map(parse);
            const machine = { start: Date.parse(job.startAt), end: Date.parse(job.finishAt) };
            if ([...slots, machine].some(slot => !Number.isFinite(slot.start) || !Number.isFinite(slot.end) || slot.end < slot.start)) {
                continue;
            }
            if (machine.end <= planningStart) continue;
            this.operator.push(...slots.filter(slot => slot.end > planningStart));
            const finishingSlot = parse(schedule.finishing);
            if (finishingSlot.end > planningStart) this.finishing.push(finishingSlot);
            this.machines.set(job.printerId, [...(this.machines.get(job.printerId) ?? []), machine]);
        }
    }

    // Tìm khoảng trống sớm nhất đủ dài trong các lịch cần dùng.
    private firstSlot(start: number, duration: number, calendars: Interval[][]): Interval {
        let candidate = start;
        const bookings = calendars.flat().filter(slot => slot.end > slot.start).sort((a, b) => a.start - b.start);
        for (const booking of bookings) {
            if (duration > 0 && overlaps({ start: candidate, end: candidate + duration }, booking)) candidate = booking.end;
        }
        return { start: candidate, end: candidate + duration };
    }

    // Chuẩn bị → in → gỡ bàn → hoàn thiện. Máy rảnh sau gỡ bàn, đơn sẵn sàng sau hoàn thiện.
    reserve(printerId: string, check: TechnicalCheck, earliest: number): { schedule: BatchResourceSchedule; machineEnd: string; packingAt: string } {
        const machineBookings = this.machines.get(printerId) ?? [];
        let earliestStart = Math.max(earliest, this.planningStart);
        // Nếu trùng lịch máy thì dời qua mẻ đang chiếm chỗ rồi thử lại.
        for (let attempt = 0; attempt <= machineBookings.length; attempt++) {
            const preparation = this.firstSlot(earliestStart, check.preparationMinutes * minutes, [this.operator, machineBookings]);
            const printEnd = preparation.end + check.durationMinutes * minutes;
            const unloading = this.firstSlot(printEnd, (check.plateReleaseMinutes ?? 0) * minutes, [this.operator]);
            const machine = { start: preparation.start, end: unloading.end };
            const conflict = machineBookings.filter(slot => overlaps(machine, slot)).sort((a, b) => a.end - b.end)[0];
            if (conflict) {
                earliestStart = conflict.end;
                continue;
            }
            // Thời gian hoàn thiện đã gồm gỡ bàn nên phải trừ phần vừa tính.
            const remainingFinishing = Math.max(0, check.finishingMinutes - (check.plateReleaseMinutes ?? 0)) * minutes;
            const finishing = this.firstSlot(unloading.end, remainingFinishing, [this.operator, this.finishing]);
            this.operator.push(preparation, unloading, finishing);
            this.finishing.push(finishing);
            this.machines.set(printerId, [...machineBookings, machine]);
            return {
                schedule: {
                    policy: 'SINGLE_OPERATOR_SHARED_FINISHING_V1',
                    preparation: output(preparation),
                    printing: { startAt: new Date(preparation.end).toISOString(), endAt: new Date(printEnd).toISOString() },
                    unloading: output(unloading),
                    finishing: output(finishing)
                },
                machineEnd: new Date(unloading.end).toISOString(),
                packingAt: new Date(finishing.end).toISOString()
            };
        }
        throw new Error('Không tìm được khoảng lịch máy hợp lệ.');
    }
}
