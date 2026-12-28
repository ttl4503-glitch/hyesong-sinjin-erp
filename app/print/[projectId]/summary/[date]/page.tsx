"use client";

// 공사 누적 집계표 — 공사 시작부터 기준일까지 투입된 내역을 한 번에 모아 인쇄한다.
// 공사 중간 점검용(기준일 = 오늘)과 공사 완료 후 정리용(기준일 = 마지막 투입일) 모두에 쓴다.

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { LaborLog, Project, formatWon, fmtDate, todayStr } from "@/lib/erp";
import { api } from "@/lib/api";

const TYPES_ORDER = ["관리자", "인력", "장비", "자재", "운반비", "외주비", "식대", "참", "잡자재"];
const PERSON_TYPES = ["관리자", "인력"];
const TAX_TYPES = ["장비", "자재", "운반비", "외주비", "잡자재"];
// 월별 표의 열 (식대·참·잡자재는 한 열로 묶음)
const MONTH_COLS: { label: string; types: string[] }[] = [
  { label: "관리자", types: ["관리자"] },
  { label: "인력", types: ["인력"] },
  { label: "장비", types: ["장비"] },
  { label: "자재", types: ["자재"] },
  { label: "운반비", types: ["운반비"] },
  { label: "외주비", types: ["외주비"] },
  { label: "식대·참·잡자재", types: ["식대", "참", "잡자재"] },
];

// 월별 표에서 공수를 함께 보여줄 열
const QTY_COLS = ["관리자", "인력", "장비"];

function MonthCell({ amount, qty, showQty }: { amount: number; qty: number; showQty: boolean }) {
  if (!amount && !(showQty && qty)) return <>-</>;
  return (
    <>
      {amount ? formatWon(amount) : showQty ? "" : "-"}
      {showQty && qty ? <div style={{ fontSize: 10, color: "#555" }}>{qty}공수</div> : null}
    </>
  );
}

const sum = (logs: LaborLog[]) => logs.reduce((s, l) => s + (Number(l.amount) || 0), 0);
const sumQty = (logs: LaborLog[]) => logs.reduce((s, l) => s + (Number(l.qty) || 0), 0);
const round2 = (n: number) => Math.round(n * 100) / 100;

function rateLabel(logs: LaborLog[]) {
  const rates = Array.from(new Set(logs.map((l) => Number(l.rate) || 0).filter((r) => r > 0))).sort((a, b) => a - b);
  if (rates.length === 0) return "-";
  if (rates.length === 1) return formatWon(rates[0]);
  return `${formatWon(rates[0])}~${formatWon(rates[rates.length - 1])}`;
}

function taxLabel(logs: LaborLog[]) {
  const yes = logs.filter((l) => l.taxInvoice).length;
  const no = logs.length - yes;
  if (yes && no) return `발행 ${yes} / 미발행 ${no}`;
  return yes ? "발행" : "미발행";
}

function groupBy(logs: LaborLog[], key: (l: LaborLog) => string) {
  const map = new Map<string, LaborLog[]>();
  logs.forEach((l) => {
    const k = key(l);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(l);
  });
  return Array.from(map.values());
}

export default function PrintSummaryPage() {
  const params = useParams<{ projectId: string; date: string }>();
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const date = decodeURIComponent(params.date || "") || todayStr();
  const [pickDate, setPickDate] = useState(date);

  useEffect(() => {
    api
      .listProjects()
      .then((projects: Project[]) => setProject(projects.find((p) => p.id === params.projectId) || null))
      .catch(() => setProject(null))
      .finally(() => setLoading(false));
  }, [params.projectId]);

  const data = useMemo(() => {
    if (!project) return null;
    const logs = project.laborLogs
      .filter((l) => (l.date || "") !== "" && (l.date || "") <= date)
      .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    const total = sum(logs);
    const byType = TYPES_ORDER.map((t) => {
      const ls = logs.filter((l) => l.type === t);
      return { type: t, count: ls.length, qty: sumQty(ls), amount: sum(ls) };
    }).filter((r) => r.count > 0);

    const dates = Array.from(new Set(logs.map((l) => l.date)));
    const firstDate = dates[0] || "";

    const months = Array.from(new Set(logs.map((l) => (l.date || "").slice(0, 7)))).map((m) => {
      const ls = logs.filter((l) => (l.date || "").startsWith(m));
      return {
        month: m,
        cols: MONTH_COLS.map((c) => sum(ls.filter((l) => c.types.includes(l.type)))),
        // 관리자·인력·장비는 단가 없이 공수만 넣는 경우가 있어 공수도 함께 보여준다
        qty: MONTH_COLS.map((c) => round2(sumQty(ls.filter((l) => c.types.includes(l.type))))),
        total: sum(ls),
      };
    });

    const persons = groupBy(
      logs.filter((l) => PERSON_TYPES.includes(l.type)),
      (l) => `${l.type}||${l.name}`
    )
      .map((ls) => ({
        type: ls[0].type,
        name: ls[0].name,
        jobType: ls[ls.length - 1].jobType || "",
        days: new Set(ls.map((l) => l.date)).size,
        qty: round2(sumQty(ls)),
        rate: rateLabel(ls),
        amount: sum(ls),
      }))
      .sort((a, b) => PERSON_TYPES.indexOf(a.type) - PERSON_TYPES.indexOf(b.type) || a.name.localeCompare(b.name));

    const equips = groupBy(
      logs.filter((l) => l.type === "장비"),
      (l) => `${l.name}||${l.vendor || ""}`
    )
      .map((ls) => ({
        name: ls[0].name,
        driver: Array.from(new Set(ls.map((l) => l.jobType).filter(Boolean))).join(", "),
        vendor: ls[0].vendor || "",
        days: new Set(ls.map((l) => l.date)).size,
        qty: round2(sumQty(ls)),
        rate: rateLabel(ls),
        amount: sum(ls),
        tax: taxLabel(ls),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const items = groupBy(
      logs.filter((l) => ["자재", "운반비", "외주비", "잡자재"].includes(l.type)),
      (l) => `${l.type}||${l.name}||${l.vendor || ""}`
    )
      .map((ls) => {
        const units = Array.from(new Set(ls.map((l) => l.unit).filter(Boolean)));
        const qty = round2(sumQty(ls));
        return {
          type: ls[0].type,
          name: ls[0].name,
          vendor: ls[0].vendor || "",
          qty: qty ? `${qty}${units.length === 1 ? units[0] : ""}` : "-",
          amount: sum(ls),
          tax: TAX_TYPES.includes(ls[0].type) ? taxLabel(ls) : "",
        };
      })
      .sort(
        (a, b) =>
          TYPES_ORDER.indexOf(a.type) - TYPES_ORDER.indexOf(b.type) ||
          a.vendor.localeCompare(b.vendor) ||
          a.name.localeCompare(b.name)
      );

    const meals = groupBy(
      logs.filter((l) => l.type === "식대" || l.type === "참"),
      (l) => `${l.type}||${l.name}`
    ).map((ls) => ({ type: ls[0].type, name: ls[0].name, count: ls.length, amount: sum(ls) }));

    const workItems = (project.workItems || [])
      .filter((w) => !w.isHeader)
      .map((w) => {
        const invested = sum(logs.filter((l) => l.workItemId === w.id));
        const budget = Number(w.amount) || 0;
        return { name: w.name, spec: w.spec, budget, invested, pct: budget > 0 ? Math.round((invested / budget) * 100) : 0 };
      })
      .filter((w) => w.budget > 0 || w.invested > 0);

    const days = dates.map((d) => {
      const ls = logs.filter((l) => l.date === d);
      return {
        date: d,
        personQty: round2(sumQty(ls.filter((l) => PERSON_TYPES.includes(l.type)))),
        equipQty: round2(sumQty(ls.filter((l) => l.type === "장비"))),
        amount: sum(ls),
        note: project.dailyNotes.find((n) => n.date === d)?.content || "",
      };
    });

    const contract = Number(project.contractAmount) || 0;
    return {
      logs,
      total,
      byType,
      firstDate,
      workDays: dates.length,
      months,
      persons,
      equips,
      items,
      meals,
      workItems,
      days,
      progressPct: contract > 0 ? Math.round((total / contract) * 100) : null,
      remaining: contract > 0 ? contract - total : null,
    };
  }, [project, date]);

  if (loading) return <div style={{ padding: 40 }}>불러오는 중...</div>;
  if (!project || !data) return <div style={{ padding: 40 }}>공사를 찾을 수 없어요.</div>;

  const contract = Number(project.contractAmount) || 0;

  return (
    <div className="print-page">
      <style>{`
        * { box-sizing: border-box; }
        body { background: #e8e6e0; }
        .print-page {
          max-width: 820px; margin: 0 auto; background: #fff; padding: 24px 28px;
          font-family: 'Malgun Gothic', -apple-system, sans-serif; color: #111; font-size: 13px;
        }
        .print-toolbar {
          display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: flex-end;
          margin-bottom: 16px; font-size: 13px;
        }
        .print-toolbar input { padding: 7px 8px; border: 1px solid #bbb; border-radius: 6px; font-size: 13px; }
        .print-toolbar button {
          padding: 9px 16px; border: 1px solid #1b3a4b; border-radius: 6px; background: #1b3a4b;
          color: #fff; font-weight: 700; font-size: 13px; cursor: pointer;
        }
        .print-toolbar button.ghost { background: #fff; color: #1b3a4b; }
        .doc-title { text-align: center; font-size: 20px; font-weight: 700; letter-spacing: 6px; margin-bottom: 4px; }
        .doc-sub { text-align: center; font-size: 12px; color: #555; margin-bottom: 16px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
        th, td { border: 1px solid #999; padding: 4px 6px; font-size: 11.5px; text-align: center; }
        th { background: #eee; font-weight: 700; }
        tr.total td { background: #f5f5f2; font-weight: 700; }
        .section-title { font-size: 13px; font-weight: 700; margin: 16px 0 6px; break-after: avoid; }
        .meta-table td { text-align: left; }
        .meta-table td.label { background: #f5f5f2; font-weight: 700; width: 90px; text-align: center; }
        .num { text-align: right; font-family: 'Consolas', monospace; white-space: nowrap; }
        .left { text-align: left; }
        .note { text-align: left; white-space: pre-wrap; max-width: 300px; }
        .empty { font-size: 12px; color: #888; margin-bottom: 14px; }
        .grand-total {
          display: flex; justify-content: space-between; padding: 10px 14px; margin-top: 16px;
          background: #1b3a4b; color: #fff; font-weight: 700; border-radius: 6px;
        }
        tr { break-inside: avoid; }
        @media print {
          body { background: #fff; }
          .print-toolbar { display: none; }
          .print-page { max-width: none; padding: 0; }
          .grand-total { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      <div className="print-toolbar">
        <span>기준일</span>
        <input type="date" value={pickDate} onChange={(e) => setPickDate(e.target.value)} />
        <button
          className="ghost"
          onClick={() => pickDate && router.replace(`/print/${project.id}/summary/${encodeURIComponent(pickDate)}`)}
          disabled={!pickDate || pickDate === date}
        >
          이 날짜로 보기
        </button>
        <button onClick={() => window.print()}>🖨 인쇄 / PDF로 저장</button>
      </div>

      <div className="doc-title">공 사 누 적 집 계 표</div>
      <div className="doc-sub">
        {data.firstDate ? `${fmtDate(data.firstDate)} ~ ` : ""}
        {fmtDate(date)} 기준 누적
        {project.completed ? " · 공사 완료" : ""}
      </div>

      <table className="meta-table">
        <tbody>
          <tr>
            <td className="label">공사명</td>
            <td colSpan={3}>{project.name}</td>
          </tr>
          <tr>
            <td className="label">회사</td>
            <td>{project.company}</td>
            <td className="label">계약금액</td>
            <td className="num">{contract > 0 ? `${formatWon(contract)}원` : "-"}</td>
          </tr>
          <tr>
            <td className="label">착공일</td>
            <td>{fmtDate(project.startDate)}</td>
            <td className="label">준공(예정)일</td>
            <td>{fmtDate(project.endDate)}</td>
          </tr>
          <tr>
            <td className="label">작업일수</td>
            <td>{data.workDays}일 (투입 기록이 있는 날)</td>
            <td className="label">누적 투입비</td>
            <td className="num" style={{ fontWeight: 700 }}>
              {formatWon(data.total)}원
            </td>
          </tr>
          {contract > 0 && (
            <tr>
              <td className="label">투입률</td>
              <td className="num" style={{ textAlign: "left", fontWeight: 700 }}>
                {data.progressPct}% (계약금액 대비)
              </td>
              <td className="label">잔액</td>
              <td className="num">{formatWon(data.remaining)}원</td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="section-title">1. 항목별 집계</div>
      {data.byType.length === 0 ? (
        <div className="empty">기준일까지 투입 기록이 없어요.</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>구분</th>
              <th>건수</th>
              <th>공수/수량</th>
              <th>금액(원)</th>
              <th>비율</th>
            </tr>
          </thead>
          <tbody>
            {data.byType.map((r) => (
              <tr key={r.type}>
                <td>{r.type}</td>
                <td className="num">{r.count}</td>
                <td className="num">
                  {PERSON_TYPES.includes(r.type) || r.type === "장비" ? `${round2(r.qty)}공수` : "-"}
                </td>
                <td className="num">{formatWon(r.amount)}</td>
                <td className="num">{data.total > 0 ? ((r.amount / data.total) * 100).toFixed(1) : "0.0"}%</td>
              </tr>
            ))}
            <tr className="total">
              <td>합계</td>
              <td className="num">{data.logs.length}</td>
              <td />
              <td className="num">{formatWon(data.total)}</td>
              <td className="num">100%</td>
            </tr>
          </tbody>
        </table>
      )}

      {data.months.length > 0 && (
        <>
          <div className="section-title">2. 월별 집계 (금액 원 · 관리자/인력/장비는 공수 함께 표시)</div>
          <table>
            <thead>
              <tr>
                <th>월</th>
                {MONTH_COLS.map((c) => (
                  <th key={c.label}>{c.label}</th>
                ))}
                <th>합계</th>
              </tr>
            </thead>
            <tbody>
              {data.months.map((m) => (
                <tr key={m.month}>
                  <td>{m.month}</td>
                  {m.cols.map((v, i) => (
                    <td key={i} className="num">
                      <MonthCell amount={v} qty={m.qty[i]} showQty={QTY_COLS.includes(MONTH_COLS[i].label)} />
                    </td>
                  ))}
                  <td className="num" style={{ fontWeight: 700 }}>
                    {formatWon(m.total)}
                  </td>
                </tr>
              ))}
              <tr className="total">
                <td>합계</td>
                {MONTH_COLS.map((c, i) => (
                  <td key={i} className="num">
                    <MonthCell
                      amount={data.months.reduce((s, m) => s + m.cols[i], 0)}
                      qty={round2(data.months.reduce((s, m) => s + m.qty[i], 0))}
                      showQty={QTY_COLS.includes(MONTH_COLS[i].label)}
                    />
                  </td>
                ))}
                <td className="num">{formatWon(data.total)}</td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      <div className="section-title">3. 인력 집계 (관리자 · 인력)</div>
      {data.persons.length === 0 ? (
        <div className="empty">기록 없음</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>구분</th>
              <th>성명</th>
              <th>직종</th>
              <th>출역일수</th>
              <th>총 공수</th>
              <th>단가</th>
              <th>금액(원)</th>
            </tr>
          </thead>
          <tbody>
            {data.persons.map((p) => (
              <tr key={p.type + p.name}>
                <td>{p.type}</td>
                <td>{p.name}</td>
                <td>{p.jobType}</td>
                <td className="num">{p.days}일</td>
                <td className="num">{p.qty}</td>
                <td className="num">{p.rate}</td>
                <td className="num">{formatWon(p.amount)}</td>
              </tr>
            ))}
            <tr className="total">
              <td colSpan={4}>합계</td>
              <td className="num">{round2(data.persons.reduce((s, p) => s + p.qty, 0))}</td>
              <td />
              <td className="num">{formatWon(data.persons.reduce((s, p) => s + p.amount, 0))}</td>
            </tr>
          </tbody>
        </table>
      )}

      <div className="section-title">4. 장비 집계</div>
      {data.equips.length === 0 ? (
        <div className="empty">기록 없음</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>장비명</th>
              <th>운전자</th>
              <th>업체명</th>
              <th>투입일수</th>
              <th>총 공수</th>
              <th>단가</th>
              <th>금액(원)</th>
              <th>세금계산서</th>
            </tr>
          </thead>
          <tbody>
            {data.equips.map((e) => (
              <tr key={e.name + e.vendor}>
                <td>{e.name}</td>
                <td>{e.driver}</td>
                <td>{e.vendor}</td>
                <td className="num">{e.days}일</td>
                <td className="num">{e.qty}</td>
                <td className="num">{e.rate}</td>
                <td className="num">{formatWon(e.amount)}</td>
                <td>{e.tax}</td>
              </tr>
            ))}
            <tr className="total">
              <td colSpan={4}>합계</td>
              <td className="num">{round2(data.equips.reduce((s, e) => s + e.qty, 0))}</td>
              <td />
              <td className="num">{formatWon(data.equips.reduce((s, e) => s + e.amount, 0))}</td>
              <td />
            </tr>
          </tbody>
        </table>
      )}

      <div className="section-title">5. 자재 · 운반비 · 외주비 · 잡자재 집계</div>
      {data.items.length === 0 ? (
        <div className="empty">기록 없음</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>구분</th>
              <th>품목/공종</th>
              <th>업체명</th>
              <th>수량</th>
              <th>금액(원)</th>
              <th>세금계산서</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((it) => (
              <tr key={it.type + it.name + it.vendor}>
                <td>{it.type}</td>
                <td className="left">{it.name}</td>
                <td className="left">{it.vendor}</td>
                <td className="num">{it.qty}</td>
                <td className="num">{formatWon(it.amount)}</td>
                <td>{it.tax}</td>
              </tr>
            ))}
            <tr className="total">
              <td colSpan={4}>합계</td>
              <td className="num">{formatWon(data.items.reduce((s, it) => s + it.amount, 0))}</td>
              <td />
            </tr>
          </tbody>
        </table>
      )}

      {data.meals.length > 0 && (
        <>
          <div className="section-title">6. 식대 · 참 집계</div>
          <table>
            <thead>
              <tr>
                <th>구분</th>
                <th>항목</th>
                <th>건수</th>
                <th>금액(원)</th>
              </tr>
            </thead>
            <tbody>
              {data.meals.map((m) => (
                <tr key={m.type + m.name}>
                  <td>{m.type}</td>
                  <td className="left">{m.name}</td>
                  <td className="num">{m.count}</td>
                  <td className="num">{formatWon(m.amount)}</td>
                </tr>
              ))}
              <tr className="total">
                <td colSpan={3}>합계</td>
                <td className="num">{formatWon(data.meals.reduce((s, m) => s + m.amount, 0))}</td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      {data.workItems.length > 0 && (
        <>
          <div className="section-title">7. 공종별 투입 (착공내역서 대비)</div>
          <table>
            <thead>
              <tr>
                <th>공종</th>
                <th>예산(원)</th>
                <th>투입(원)</th>
                <th>투입률</th>
              </tr>
            </thead>
            <tbody>
              {data.workItems.map((w, i) => (
                <tr key={i}>
                  <td className="left">
                    {w.name}
                    {w.spec ? ` (${w.spec})` : ""}
                  </td>
                  <td className="num">{formatWon(w.budget)}</td>
                  <td className="num">{formatWon(w.invested)}</td>
                  <td className="num">{w.budget > 0 ? `${w.pct}%` : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {data.days.length > 0 && (
        <>
          <div className="section-title">{data.workItems.length > 0 ? "8" : "7"}. 일자별 투입 내역</div>
          <table>
            <thead>
              <tr>
                <th>날짜</th>
                <th>인력 공수</th>
                <th>장비 공수</th>
                <th>금액(원)</th>
                <th>작업내용</th>
              </tr>
            </thead>
            <tbody>
              {data.days.map((d) => (
                <tr key={d.date}>
                  <td style={{ whiteSpace: "nowrap" }}>{d.date}</td>
                  <td className="num">{d.personQty || "-"}</td>
                  <td className="num">{d.equipQty || "-"}</td>
                  <td className="num">{formatWon(d.amount)}</td>
                  <td className="note">{d.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <div className="grand-total">
        <span>{fmtDate(date)}까지 누적 투입비</span>
        <span>{formatWon(data.total)}원</span>
      </div>
    </div>
  );
}
