import { NextResponse } from "next/server";
import { auth } from "@/../auth";
import { prisma } from "@/lib/prisma";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(
  request: Request,
  context: RouteContext
) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    if (session.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Administrator access required." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = await request.json();

    const {
      title,
      sku,
      category,
      categoryId,
      price,
      compareAtPrice,
      stock,
      description,
      images,
      isFeatured,
      tags,
      colors,
    } = body;

    const resolvedCategoryId = categoryId ?? category;

    if (
      title === undefined &&
      sku === undefined &&
      resolvedCategoryId === undefined &&
      price === undefined &&
      compareAtPrice === undefined &&
      stock === undefined &&
      description === undefined &&
      images === undefined &&
      isFeatured === undefined &&
      tags === undefined &&
      colors === undefined
    ) {
      return NextResponse.json(
        { error: "No product changes were provided." },
        { status: 400 }
      );
    }

    const product = await prisma.product.update({
      where: { id },
      data: {
        ...(title !== undefined && { title }),
        ...(sku !== undefined && { sku }),
        ...(resolvedCategoryId !== undefined && {
          category: {
            connect: { id: resolvedCategoryId },
          },
        }),
        ...(price !== undefined && { price: Number(price) }),
        ...(compareAtPrice !== undefined && {
          compareAtPrice:
            compareAtPrice === null ? null : Number(compareAtPrice),
        }),
        ...(stock !== undefined && {
          stock: Math.max(0, Number(stock)),
        }),
        ...(description !== undefined && { description }),
        ...(images !== undefined && {
          images: Array.isArray(images) ? images : [],
        }),
        ...(isFeatured !== undefined && {
          isFeatured: Boolean(isFeatured),
        }),
        ...(tags !== undefined && {
          tags: Array.isArray(tags) ? tags : [],
        }),
        ...(colors !== undefined && {
          colors: {
            deleteMany: {},
            create: Array.isArray(colors) ? colors.map((color: any) => ({
              name: String(color.name ?? ""),
              hex: String(color.hex ?? "#000000"),
              inStock: color.inStock !== false,
              images: Array.isArray(color.images) ? color.images.filter((image: unknown): image is string => typeof image === "string") : [],
            })) : [],
          },
        }),
      },
      include: { colors: true },
    });

    return NextResponse.json(product);
  } catch (error) {
    console.error("Failed to update product:", error);

    return NextResponse.json(
      { error: "Failed to update product." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext
) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    if (session.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Administrator access required." },
        { status: 403 }
      );
    }

    const { id } = await context.params;

    const product = await prisma.product.findUnique({
      where: { id },
    });

    if (!product) {
      return NextResponse.json(
        { error: "Product not found." },
        { status: 404 }
      );
    }

    await prisma.product.delete({
      where: { id },
    });

    return NextResponse.json({
      success: true,
      id,
    });
  } catch (error) {
    console.error("Failed to delete product:", error);

    return NextResponse.json(
      { error: "Failed to delete product." },
      { status: 500 }
    );
  }
}
