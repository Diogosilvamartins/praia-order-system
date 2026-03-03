import { useState } from "react";
import { Order, OrderStatus } from "@/types/menu";

const initialOrders: Order[] = [
  {
    id: "001",
    table: "Mesa 3",
    items: [
      { menuItem: { id: "d1", name: "Caipirinha", description: "", price: 22, category: "drinks", available: true }, quantity: 2 },
      { menuItem: { id: "p1", name: "Porção de Camarão", description: "", price: 55, category: "petiscos", available: true }, quantity: 1 },
    ],
    status: "preparando",
    createdAt: new Date(Date.now() - 15 * 60000),
    total: 99,
  },
  {
    id: "002",
    table: "Guarda-Sol 7",
    items: [
      { menuItem: { id: "b1", name: "Água de Coco", description: "", price: 8, category: "bebidas", available: true }, quantity: 3 },
      { menuItem: { id: "pr2", name: "Moqueca de Camarão", description: "", price: 78, category: "pratos", available: true }, quantity: 2 },
    ],
    status: "novo",
    createdAt: new Date(Date.now() - 3 * 60000),
    total: 180,
  },
  {
    id: "003",
    table: "Mesa 1",
    items: [
      { menuItem: { id: "b4", name: "Cerveja Long Neck", description: "", price: 14, category: "bebidas", available: true }, quantity: 4 },
      { menuItem: { id: "p4", name: "Batata Frita", description: "", price: 28, category: "petiscos", available: true }, quantity: 1 },
    ],
    status: "pronto",
    createdAt: new Date(Date.now() - 25 * 60000),
    total: 84,
  },
  {
    id: "004",
    table: "Guarda-Sol 2",
    items: [
      { menuItem: { id: "d2", name: "Piña Colada", description: "", price: 28, category: "drinks", available: true }, quantity: 2 },
    ],
    status: "entregue",
    createdAt: new Date(Date.now() - 45 * 60000),
    total: 56,
  },
];

export function useOrders() {
  const [orders, setOrders] = useState<Order[]>(initialOrders);

  const updateOrderStatus = (orderId: string, status: OrderStatus) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status } : o))
    );
  };

  const addOrder = (order: Order) => {
    setOrders((prev) => [order, ...prev]);
  };

  const todayTotal = orders
    .filter((o) => o.status !== "cancelado")
    .reduce((sum, o) => sum + o.total, 0);

  const activeOrders = orders.filter(
    (o) => o.status !== "entregue" && o.status !== "cancelado"
  );

  return { orders, activeOrders, todayTotal, updateOrderStatus, addOrder };
}
