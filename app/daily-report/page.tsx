"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";
import { Project, LaborLog, formatWon, fmtDate, todayStr } from "@/lib/erp";

const TYPE_CLASS: Record<string, string> = {
  관리자: "manager",
  인력: "person",
  장비: "equip",
  자재: "material",
  식대: "meal",
  참: "snack",
  운반비: "freight",
  외주비: "outsource",
  잡자재: "misc",
};
const TYPES_ORDER = ["관리자", "인력", "장비", "자재", "식대", "참", "운반비", "외주비", "잡자재"];

interface ProjectDayEntry {
  projectId: string;
  company: string;
  projectName: string;
  logs: LaborLog[];
  amount: number;
}

export default function DailyReportPage() {
  const { user } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState(todayStr().slice(0, 7));
  const [openDates, setOpenDates] = useState<Record<string, boolean>>({});
  // 날짜·현장·항목(인력/장비 등) 단위로 펼친 상세 목록
  const [openTypes, setOpenTypes] = useState<Record<string, boolean>>({});
  const [receiptImage, setReceiptImage] = useState<string | null>(null);
  const [receiptBusyId, setReceiptBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!user.isAdmin) {
      setLoading(false);
      return;
    }
    api
      .listProjects()
      .then(setProjects)
      .finally(() => setLoading(false));
  }, [user.isAdmin]);

  const byDate = useMemo(() => {
    const map = new Map<string, Map<string, ProjectDayEntry>>();
    projects.forEach((p) => {
      p.laborLogs.forEach((l) => {
        const date = l.date || "";
        if (!date.startsWith(month)) return;
        if (!map.has(date)) map.set(date, new Map());
        const dayMap = map.get(date)!;
        if (!dayMap.has(p.id)) {
          dayMap.set(p.id, { projectId: p.id, company: p.company, projectName: p.name, logs: [], amount: 0 });
        }
        const entry = dayMap.get(p.id)!;
        entry.logs.push(l);
        entry.amount += Number(l.amount) || 0;
      });
    });
    return Array.from(map.entries())
      .map(([date, projMap]) => {
        const list = Array.from(projMap.values()).sort(
          (a, b) => a.company.localeCompare(b.company) || a.projectName.localeCompare(b.projectName)
        );
        return { date, projects: list, amount: list.reduce((s, e) => s + e.amount, 0) };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [projects, month]);

  function toggleDate(d: string) {
    setOpenDates((prev) => ({ ...prev, [d]: !prev[d] }));
  }

  function toggleType(key: string) {
    setOpenTypes((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function showReceipt(logId: string) {
    setReceiptBusyId(logId);
    try {
      const { imageData } = await api.getReceipt(logId);
      setReceiptImage(imageData);
    } catch {
      alert("사진을 불러오지 못했어요.");
    } finally {
      setReceiptBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="app">
        <div className="loading">불러오는 중...</div>
      </div>
    );
  }

  if (!user.isAdmin) {
    return (
      <div className="app">
        <div className="topbar">
          <h1>
            날짜별 <span>작업일보 모아보기</span>
          </h1>
        </div>
        <div style={{ padding: "16px" }}>
          <div className="login-error">관리자만 접근할 수 있는 화면이에요.</div>
          <div style={{ marginTop: 12 }}>
            <Link href="/" className="back-link">
              ← 돌아가기
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <div className="topbar">
        <h1>
          날짜별 <span>작업일보 모아보기</span>
        </h1>
      </div>

      <div style={{ padding: "12px 16px 0 16px" }}>
        <Link href="/" className="back-link">
          ← 돌아가기
        </Link>
      </div>

      <div style={{ padding: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 14 }}
          />
        </div>
        <div style={{ fontSize: 12.5, color: "#8a8371", margin: "0 0 14px" }}>
          이 달에 실제로 투입 기록이 있는 날짜만 폴더로 모아서 보여드려요. 날짜를 눌러 펼치면 그날 투입된 현장 목록이 나오고, 인력·장비 같은 항목을 누르면 자세한 내용이 나와요.
        </div>

        {byDate.length === 0 ? (
          <div className="empty">이 달에는 투입 기록이 없어요.</div>
        ) : (
          byDate.map((d) => {
            const isOpen = !!openDates[d.date];
            return (
              <div className="lg-group" key={d.date}>
                <div className="lg-group-header" onClick={() => toggleDate(d.date)}>
                  <span style={{ fontSize: 15 }}>{isOpen ? "📂" : "📁"}</span>
                  <div className="lg-group-meta" style={{ flex: "none", fontWeight: 700, color: "var(--ink)" }}>
                    {fmtDate(d.date)}
                  </div>
                  <div className="lg-group-meta">
                    {d.projects.length}개 현장 · {formatWon(d.amount)}원
                  </div>
                  <div className={`chevron ${isOpen ? "open" : ""}`}>▸</div>
                </div>
                {isOpen && (
                  <div className="lg-group-body">
                    {d.projects.map((pe) => {
                      const byType = TYPES_ORDER.map((type) => ({
                        type,
                        logs: pe.logs.filter((l) => l.type === type),
                      })).filter((g) => g.logs.length > 0);
                      return (
                        <div key={pe.projectId} style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                            <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                              [{pe.company}] {pe.projectName}
                            </div>
                            <a
                              href={`/print/${pe.projectId}/${encodeURIComponent(d.date)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="wi-upload-btn"
                              style={{ fontSize: 11, textDecoration: "none", flexShrink: 0 }}
                            >
                              🖨 인쇄
                            </a>
                          </div>
                          <div style={{ fontSize: 12, color: "#6b6455", marginTop: 2 }}>
                            {pe.logs.length}건 · {formatWon(pe.amount)}원
                          </div>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                            {byType.map((g) => {
                              const key = `${d.date}|${pe.projectId}|${g.type}`;
                              const opened = !!openTypes[key];
                              return (
                                <span
                                  key={g.type}
                                  className={`lg-type ${TYPE_CLASS[g.type] || "misc"}`}
                                  style={{ cursor: "pointer", outline: opened ? "2px solid var(--ink)" : "none" }}
                                  onClick={() => toggleType(key)}
                                >
                                  {g.type} {g.logs.length} {opened ? "▾" : "▸"}
                                </span>
                              );
                            })}
                          </div>
                          {byType
                            .filter((g) => openTypes[`${d.date}|${pe.projectId}|${g.type}`])
                            .map((g) => {
                              const total = g.logs.reduce((s, l) => s + (Number(l.amount) || 0), 0);
                              return (
                                <div
                                  key={g.type}
                                  style={{
                                    marginTop: 8,
                                    border: "1px solid var(--line)",
                                    borderRadius: 6,
                                    background: "#fff",
                                    padding: "6px 10px",
                                  }}
                                >
                                  <div
                                    style={{
                                      display: "flex",
                                      justifyContent: "space-between",
                                      fontSize: 12,
                                      fontWeight: 700,
                                      padding: "2px 0 6px",
                                      borderBottom: "1px solid var(--line)",
                                    }}
                                  >
                                    <span>{g.type} 상세</span>
                                    <span>{formatWon(total)}원</span>
                                  </div>
                                  {g.logs.map((l) => {
                                    // 인력·관리자: 이름 · 직종 / 장비: 장비명 · 운전자
                                    const title = [l.name, l.jobType].filter(Boolean).join(" · ");
                                    const parts = [
                                      l.qty ? `${l.qty}${l.unit || ""}` : "",
                                      l.rate ? `단가 ${formatWon(l.rate)}원` : "",
                                    ].filter(Boolean);
                                    const showTax = ["장비", "자재", "운반비", "외주비", "잡자재"].includes(l.type);
                                    return (
                                      <div
                                        key={l.id}
                                        style={{
                                          display: "flex",
                                          alignItems: "flex-start",
                                          gap: 8,
                                          padding: "6px 0",
                                          borderBottom: "1px dashed var(--line)",
                                          fontSize: 12,
                                        }}
                                      >
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                          <div style={{ fontWeight: 600 }}>
                                            {title || "-"}
                                            {showTax && (
                                              <span className={`tax-badge ${l.taxInvoice ? "issued" : "pending"}`}>
                                                {l.taxInvoice ? "계산서 발행" : "계산서 미발행"}
                                              </span>
                                            )}
                                          </div>
                                          <div style={{ color: "#6b6455", marginTop: 2 }}>
                                            {[...parts, l.vendor, l.note].filter(Boolean).join(" · ") || "-"}
                                          </div>
                                        </div>
                                        <div style={{ textAlign: "right", flexShrink: 0 }}>
                                          <div style={{ fontWeight: 700, fontFamily: "var(--mono)" }}>
                                            {formatWon(l.amount)}원
                                          </div>
                                          {l.receipt && (
                                            <span
                                              style={{ fontSize: 11, color: "var(--blueprint-light)", cursor: "pointer" }}
                                              onClick={() => showReceipt(l.id)}
                                            >
                                              {receiptBusyId === l.id ? "불러오는 중..." : "📷 사진 보기"}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            })}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {receiptImage && (
        <div
          onClick={() => setReceiptImage(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.75)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 1000,
          }}
        >
          <img
            src={receiptImage}
            alt="영수증·세금계산서 사진"
            style={{ maxWidth: "100%", maxHeight: "85vh", borderRadius: 6, background: "#fff" }}
          />
          <div style={{ color: "#fff", fontSize: 13, marginTop: 10 }}>아무 곳이나 누르면 닫혀요</div>
        </div>
      )}
    </div>
  );
}
