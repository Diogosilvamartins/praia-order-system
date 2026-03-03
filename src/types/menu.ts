export interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: MenuCategory;
  image?: string;
  available: boolean;
}

export type MenuCategory = 'bebidas' | 'petiscos' | 'pratos' | 'sobremesas' | 'drinks';

export interface Order {
  id: string;
  table: string;
  items: OrderItem[];
  status: OrderStatus;
  createdAt: Date;
  total: number;
}

export interface OrderItem {
  menuItem: MenuItem;
  quantity: number;
  notes?: string;
}

export type OrderStatus = 'novo' | 'preparando' | 'pronto' | 'entregue' | 'cancelado';
