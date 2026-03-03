import { MenuItem } from "@/types/menu";

export const menuItems: MenuItem[] = [
  // Bebidas
  { id: "b1", name: "Água de Coco", description: "Água de coco natural gelada", price: 8, category: "bebidas", available: true },
  { id: "b2", name: "Suco Natural", description: "Suco de frutas frescas da estação", price: 12, category: "bebidas", available: true },
  { id: "b3", name: "Refrigerante", description: "Lata 350ml - diversas opções", price: 7, category: "bebidas", available: true },
  { id: "b4", name: "Cerveja Long Neck", description: "Cerveja premium gelada 355ml", price: 14, category: "bebidas", available: true },
  { id: "b5", name: "Água Mineral", description: "500ml com ou sem gás", price: 5, category: "bebidas", available: true },

  // Drinks
  { id: "d1", name: "Caipirinha", description: "Limão, cachaça artesanal, açúcar e gelo", price: 22, category: "drinks", available: true },
  { id: "d2", name: "Piña Colada", description: "Rum, leite de coco e abacaxi", price: 28, category: "drinks", available: true },
  { id: "d3", name: "Mojito", description: "Rum, hortelã, limão e água com gás", price: 26, category: "drinks", available: true },
  { id: "d4", name: "Gin Tônica Tropical", description: "Gin, tônica, frutas tropicais e especiarias", price: 30, category: "drinks", available: true },

  // Petiscos
  { id: "p1", name: "Porção de Camarão", description: "Camarões empanados crocantes com molho tártaro", price: 55, category: "petiscos", available: true },
  { id: "p2", name: "Bolinho de Peixe", description: "6 unidades com molho de pimenta", price: 35, category: "petiscos", available: true },
  { id: "p3", name: "Casquinha de Siri", description: "Siri desfiado gratinado na casca", price: 25, category: "petiscos", available: true },
  { id: "p4", name: "Batata Frita", description: "Porção generosa com sal e orégano", price: 28, category: "petiscos", available: true },

  // Pratos
  { id: "pr1", name: "Peixe Grelhado", description: "Filé de peixe fresco com legumes e arroz", price: 65, category: "pratos", available: true },
  { id: "pr2", name: "Moqueca de Camarão", description: "Moqueca capixaba com pirão e arroz", price: 78, category: "pratos", available: true },
  { id: "pr3", name: "Lagosta Grelhada", description: "Lagosta inteira com manteiga de ervas", price: 120, category: "pratos", available: true },
  { id: "pr4", name: "Açaí na Tigela", description: "Açaí com granola, banana e mel", price: 25, category: "pratos", available: true },

  // Sobremesas
  { id: "s1", name: "Pudim de Coco", description: "Pudim cremoso de coco com calda de caramelo", price: 18, category: "sobremesas", available: true },
  { id: "s2", name: "Sorvete Tropical", description: "3 bolas - manga, maracujá e coco", price: 22, category: "sobremesas", available: true },
];
