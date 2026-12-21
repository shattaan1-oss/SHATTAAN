import { NextResponse } from "next/server";
import { auth } from "@/../auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    if (session.user.role === 'CUSTOMER' && !session.user.emailVerifiedAt) {
      return NextResponse.json({ error: 'Email verification required.' }, { status: 403 });
    }

    const customerId = session.user.customerId;

    if (!customerId) {
      return NextResponse.json(
        { error: "No customer account is linked to this user." },
        { status: 404 }
      );
    }

    const customer = await prisma.customer.findUnique({
      where: {
        id: customerId,
      },
      include: {
        addresses: true,
      },
    });

    if (!customer) {
      return NextResponse.json(
        { error: "Customer account not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ...customer,
      totalSpent: Number(customer.totalSpent),
    });
  } catch (error) {
    console.error("Failed to load customer profile:", error);

    return NextResponse.json(
      { error: "Failed to load customer profile." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    if (session.user.role === 'CUSTOMER' && !session.user.emailVerifiedAt) {
      return NextResponse.json({ error: 'Email verification required.' }, { status: 403 });
    }

    const customerId = session.user.customerId;

    if (!customerId) {
      return NextResponse.json(
        { error: "No customer account is linked to this user." },
        { status: 404 }
      );
    }

    const body = await request.json();

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const requestedEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";

    if (!name) {
      return NextResponse.json(
        { error: "Please enter a valid name." },
        { status: 400 }
      );
    }
    const updatedCustomer = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findUnique({
        where: { id: customerId },
      });

      if (!customer) {
        throw new Error("CUSTOMER_NOT_FOUND");
      }

      if (requestedEmail && requestedEmail !== customer.email.trim().toLowerCase()) {
        throw new Error("EMAIL_CHANGE_REQUIRES_VERIFICATION");
      }

      const linkedUser = await tx.user.findUnique({
        where: { customerId },
      });

      if (linkedUser) {
        await tx.user.update({
          where: { id: linkedUser.id },
          data: { name },
        });
      }

      return await tx.customer.update({
        where: { id: customerId },
        data: { name, phone },
        include: { addresses: true },
      });
    });

    return NextResponse.json({
      ...updatedCustomer,
      totalSpent: Number(updatedCustomer.totalSpent),
    });
  } catch (error) {
    console.error("Failed to update customer profile:", error);

    if (error instanceof Error && error.message === "EMAIL_ALREADY_IN_USE") {
      return NextResponse.json(
        { error: "This email address is already in use." },
        { status: 409 }
      );
    }

    if (error instanceof Error && error.message === "CUSTOMER_NOT_FOUND") {
      return NextResponse.json(
        { error: "Customer account not found." },
        { status: 404 }
      );
    }

    if (error instanceof Error && error.message === "EMAIL_CHANGE_REQUIRES_VERIFICATION") {
      return NextResponse.json(
        { error: "Email changes require verification. Use the email verification flow." },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { error: "Failed to save profile. Please try again." },
      { status: 500 }
    );
  }
}
