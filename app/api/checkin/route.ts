import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// 공개 API (로그인 불필요) — 현장 QR을 찍은 작업자/장비기사용.

const CLOSED_MESSAGE = "이 현장은 QR 출역을 받지 않아요. 현장 관리자에게 문의하세요.";

// GET /api/checkin?site=<projectId>
// 현장 이름 + 고정현장 여부 + 인원 명부 이름 + 이전에 쓰던 장비명 목록
export async function GET(req: NextRequest) {
  const site = req.nextUrl.searchParams.get("site") || "";
  if (!site) return NextResponse.json({ error: "현장 정보가 없어요." }, { status: 400 });
  const project = await prisma.project.findUnique({
    where: { id: site },
    select: { name: true, isFixedSite: true, completed: true, qrEnabled: true, deletedAt: true },
  });
  if (!project || project.deletedAt) return NextResponse.json({ error: "현장을 찾을 수 없어요." }, { status: 404 });
  // 완료된 공사이거나 QR 받기를 끈 현장은 출역을 받지 않는다.
  if (project.completed || !project.qrEnabled) {
    return NextResponse.json({ error: CLOSED_MESSAGE, siteName: project.name }, { status: 403 });
  }

  const workers = await prisma.worker.findMany({ where: { deletedAt: null }, select: { name: true }, orderBy: { name: "asc" } });
  const equips = await prisma.laborLog.findMany({
    where: { type: "장비" },
    select: { name: true },
    distinct: ["name"],
    orderBy: { name: "asc" },
  });

  return NextResponse.json({
    siteName: project.name,
    isFixedSite: project.isFixedSite,
    completed: project.completed,
    names: workers.map((w) => w.name),
    equipNames: equips.map((e) => e.name).filter(Boolean),
  });
}

// POST /api/checkin  { site, name, date, type?, action? }
// type: "인력"(기본) | "장비". 오늘 그 현장 작업일보에 1공수 자동 등록. 하루 1회 중복 방지.
// action: "checkin"(기본) | "checkout" — 고정 현장은 화면에서 출근/퇴근을 직접 골라 보낸다.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const site = String(body.site || "");
  const name = String(body.name || "").trim();
  const date = String(body.date || "").trim();
  const type = body.type === "장비" ? "장비" : "인력";
  const action = body.action === "checkout" ? "checkout" : "checkin";

  if (!site) return NextResponse.json({ error: "현장 정보가 없어요." }, { status: 400 });
  if (!name) {
    return NextResponse.json(
      { error: type === "장비" ? "장비명을 입력해주세요." : "이름을 선택해주세요." },
      { status: 400 }
    );
  }
  if (!date) return NextResponse.json({ error: "날짜 정보가 없어요." }, { status: 400 });

  const project = await prisma.project.findUnique({
    where: { id: site },
    select: { id: true, name: true, isFixedSite: true, completed: true, qrEnabled: true, deletedAt: true },
  });
  if (!project || project.deletedAt) return NextResponse.json({ error: "현장을 찾을 수 없어요." }, { status: 404 });
  if (project.completed || !project.qrEnabled) {
    return NextResponse.json({ error: CLOSED_MESSAGE }, { status: 403 });
  }

  // 오늘 이 현장에서 같은 이름(사람/장비)·같은 유형의 QR 기록이 이미 있는지
  const existing = await prisma.laborLog.findFirst({
    where: { projectId: site, date, name, type, source: "qr" },
  });

  if (action === "checkout") {
    if (!project.isFixedSite) {
      return NextResponse.json({ error: "고정 현장이 아니라서 퇴근 처리를 할 수 없어요." }, { status: 400 });
    }
    if (!existing) {
      return NextResponse.json({ error: "오늘 출근 기록이 없어요. 먼저 출근을 눌러주세요." }, { status: 400 });
    }
    if (existing.checkOutAt) {
      return NextResponse.json({ status: "already", name, type, siteName: project.name });
    }
    // 퇴근 시각 기준(한국시간) 오후 1시 이전이면 0.5공수, 그 이후면 1공수로 확정
    const now = new Date();
    const kstHour = (now.getUTCHours() + 9) % 24;
    const qty = kstHour < 13 ? 0.5 : 1;
    await prisma.laborLog.update({
      where: { id: existing.id },
      data: { checkOutAt: now, qty, amount: qty * existing.rate },
    });
    return NextResponse.json({ status: "checkout", name, type, siteName: project.name, qty });
  }

  if (existing) {
    return NextResponse.json({ status: "already", name, type, siteName: project.name });
  }

  // 같은 이름·유형의 최근 기록에서 직종·단가 자동 채움
  const known = await prisma.laborLog.findFirst({
    where: { name, type },
    orderBy: { date: "desc" },
    select: { jobType: true, rate: true },
  });
  const rate = known?.rate || 0;

  const log = await prisma.laborLog.create({
    data: {
      projectId: site,
      type,
      jobType: known?.jobType || "",
      name,
      qty: 1,
      unit: "공수",
      rate,
      amount: rate * 1,
      date,
      note: type === "장비" ? "QR 장비" : "QR 출역",
      source: "qr",
      checkInAt: new Date(),
    },
  });
  void log;

  return NextResponse.json({ status: "checkin", name, type, siteName: project.name });
}
