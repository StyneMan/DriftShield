import { d } from "../src";

/** Reference schemas shared by every implementation. See conformance/reference-schemas.md. */
export const User = d.object(
  {
    id: d.int(),
    emailAddress: d.string({ aliases: ["mail"] }),
    displayName: d.string({ optional: true }),
    age: d.int({ optional: true, nullable: true }),
    role: d.enum(["admin", "editor", "viewer"], {
      optional: true,
      default: "viewer",
      fallback: "viewer",
    }),
    active: d.boolean({ optional: true, default: true }),
    tags: d.array(d.string(), { optional: true }),
    createdAt: d.date({ optional: true }),
    address: d.object(
      { city: d.string(), zip: d.string(), country: d.string({ default: "US" }) },
      { name: "Address", optional: true },
    ),
  },
  { name: "User" },
);

export const OrderItem = d.object(
  { sku: d.string(), qty: d.int({ default: 1 }), price: d.number() },
  { name: "OrderItem" },
);

export const Order = d.object(
  {
    id: d.string(),
    userId: d.int(),
    status: d.enum(["pending", "paid", "shipped", "cancelled"]),
    total: d.number(),
    items: d.array(OrderItem),
    placedAt: d.date(),
    note: d.string({ optional: true, nullable: true }),
  },
  { name: "Order" },
);

export const Settings = d.object(
  {
    version: d.literal(2),
    flags: d.record(d.boolean(), { default: {} }),
    threshold: d.union([d.number(), d.string()]),
    matrix: d.array(d.array(d.int()), { optional: true }),
    meta: d.any({ optional: true }),
  },
  { name: "Settings" },
);

export const referenceSchemas = { User, Order, Settings } as const;
