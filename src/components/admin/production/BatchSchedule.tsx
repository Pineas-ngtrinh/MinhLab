// Hiển thị lịch chạy máy và khung thời gian từng mẻ trong phương án sản xuất.
import type { BatchResourceSchedule } from '../../../contracts/production';

const time = (value: string) => new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
export function BatchSchedule({ schedule }: { schedule?: BatchResourceSchedule }) {
    if (!schedule) return <p className="text-sm text-[#C8A261]">Chưa có lịch nhân sự và hậu xử lý. Cần tính lại phương án trước khi duyệt mới.</p>;
    const stages = [
        ['Chuẩn bị', schedule.preparation], ['In trên máy', schedule.printing],
        ['Tháo / xử lý bàn', schedule.unloading], ['Hậu xử lý', schedule.finishing],
    ] as const;
    return <div className="space-y-2 text-sm text-[#A5ADB8]">
        <p>Lịch dùng chung một người thao tác và một trạm hậu xử lý; máy có thể in song song.</p>
        <dl className="grid gap-2 sm:grid-cols-2">{stages.map(([label, slot]) => <div key={label} className="min-w-0"><dt className="font-medium text-[#F4F1EA]">{label}</dt><dd className="break-words">{time(slot.startAt)} → {time(slot.endAt)}</dd></div>)}</dl>
    </div>;
}
