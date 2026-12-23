import { NextResponse } from "next/server";
import { auth } from "@/../auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    if (session.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Forbidden." },
        { status: 403, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const customers = await prisma.customer.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        joinedDate: true,
        totalOrders: true,
        totalSpent: true,
        status: true,
      },
      orderBy: { joinedDate: "desc" },
    });

    return NextResponse.json(
      customers.map((customer) => ({
        ...customer,
        joinedDate: customer.joinedDate.toISOString(),
        totalSpent: Number(customer.totalSpent),
      })),
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to load customers." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
