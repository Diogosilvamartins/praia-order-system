export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      ai_usage: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          kind: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          created_at: string
          id: string
          key: string
          tenant_id: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key: string
          tenant_id?: string
          updated_at?: string
          value: string
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          tenant_id?: string
          updated_at?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      asaas_webhook_events: {
        Row: {
          event_id: string
          event_type: string
          id: string
          payload: Json | null
          processed_at: string | null
        }
        ComputedFields: never
        Insert: {
          event_id: string
          event_type: string
          id?: string
          payload?: Json | null
          processed_at?: string | null
        }
        Update: {
          event_id?: string
          event_type?: string
          id?: string
          payload?: Json | null
          processed_at?: string | null
        }
        Relationships: []
      }
      cash_movements: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          description: string | null
          id: string
          order_id: string | null
          payment_method: string
          session_id: string
          tenant_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          order_id?: string | null
          payment_method?: string
          session_id: string
          tenant_id?: string
          type: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          order_id?: string | null
          payment_method?: string
          session_id?: string
          tenant_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_movements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_sessions: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          closing_amount: number | null
          expected_amount: number | null
          id: string
          notes: string | null
          opened_at: string
          opened_by: string
          opening_amount: number
          status: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          closing_amount?: number | null
          expected_amount?: number | null
          id?: string
          notes?: string | null
          opened_at?: string
          opened_by: string
          opening_amount?: number
          status?: string
          tenant_id?: string
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          closing_amount?: number | null
          expected_amount?: number | null
          id?: string
          notes?: string | null
          opened_at?: string
          opened_by?: string
          opening_amount?: number
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_sessions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string
          display_order: number
          emoji: string
          id: string
          is_active: boolean
          name: string
          preparation_area: string
          sort_order: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          emoji?: string
          id?: string
          is_active?: boolean
          name: string
          preparation_area?: string
          sort_order?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_order?: number
          emoji?: string
          id?: string
          is_active?: boolean
          name?: string
          preparation_area?: string
          sort_order?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      establishment_events: {
        Row: {
          created_at: string
          description: string
          event_date: string | null
          id: string
          image_url: string | null
          is_active: boolean
          tenant_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          event_date?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          tenant_id: string
          title: string
        }
        Update: {
          created_at?: string
          description?: string
          event_date?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          tenant_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "establishment_events_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      infinitepay_payments: {
        Row: {
          amount_cents: number
          capture_method: string | null
          created_at: string
          handle: string
          kind: string
          order_id: string | null
          order_nsu: string
          paid_at: string | null
          payload: NonNullable<Json>
          slug: string | null
          status: string
          tenant_id: string
          transaction_nsu: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          capture_method?: string | null
          created_at?: string
          handle: string
          kind: string
          order_id?: string | null
          order_nsu?: string
          paid_at?: string | null
          payload?: NonNullable<Json>
          slug?: string | null
          status?: string
          tenant_id?: string
          transaction_nsu?: string | null
        }
        Update: {
          amount_cents?: number
          capture_method?: string | null
          created_at?: string
          handle?: string
          kind?: string
          order_id?: string | null
          order_nsu?: string
          paid_at?: string | null
          payload?: NonNullable<Json>
          slug?: string | null
          status?: string
          tenant_id?: string
          transaction_nsu?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "infinitepay_payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ingredients: {
        Row: {
          cost_per_unit: number
          created_at: string
          expiry_date: string | null
          id: string
          min_stock: number
          name: string
          stock_quantity: number
          tenant_id: string
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cost_per_unit?: number
          created_at?: string
          expiry_date?: string | null
          id?: string
          min_stock?: number
          name: string
          stock_quantity?: number
          tenant_id?: string
          unit?: string
          updated_at?: string
        }
        Update: {
          cost_per_unit?: number
          created_at?: string
          expiry_date?: string | null
          id?: string
          min_stock?: number
          name?: string
          stock_quantity?: number
          tenant_id?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ingredients_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      instagram_integrations: {
        Row: {
          access_token: string | null
          auto_post_enabled: boolean
          created_at: string
          has_access_token: boolean | null
          instagram_business_account_id: string | null
          last_auto_post_on: string | null
          preferred_post_time: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          auto_post_enabled?: boolean
          created_at?: string
          has_access_token?: never
          instagram_business_account_id?: string | null
          last_auto_post_on?: string | null
          preferred_post_time?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          access_token?: string | null
          auto_post_enabled?: boolean
          created_at?: string
          has_access_token?: never
          instagram_business_account_id?: string | null
          last_auto_post_on?: string | null
          preferred_post_time?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instagram_integrations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_items: {
        Row: {
          allows_meat_doneness: boolean
          available: boolean
          category: Database["public"]["Enums"]["menu_category"]
          category_id: string | null
          created_at: string
          description: string
          id: string
          image: string | null
          name: string
          preparation_area: string
          price: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allows_meat_doneness?: boolean
          available?: boolean
          category?: Database["public"]["Enums"]["menu_category"]
          category_id?: string | null
          created_at?: string
          description?: string
          id?: string
          image?: string | null
          name: string
          preparation_area?: string
          price: number
          tenant_id?: string
          updated_at?: string
        }
        Update: {
          allows_meat_doneness?: boolean
          available?: boolean
          category?: Database["public"]["Enums"]["menu_category"]
          category_id?: string | null
          created_at?: string
          description?: string
          id?: string
          image?: string | null
          name?: string
          preparation_area?: string
          price?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      mercadopago_accounts: {
        Row: {
          access_token: string | null
          connected_via: string | null
          created_at: string
          environment: string
          id: string
          is_connected: boolean
          mp_user_id: string | null
          oauth_return_origin: string | null
          oauth_state: string | null
          oauth_state_expires_at: string | null
          online_enabled: boolean
          public_key: string | null
          refresh_token: string | null
          tenant_id: string
          token_expires_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          connected_via?: string | null
          created_at?: string
          environment?: string
          id?: string
          is_connected?: boolean
          mp_user_id?: string | null
          oauth_return_origin?: string | null
          oauth_state?: string | null
          oauth_state_expires_at?: string | null
          online_enabled?: boolean
          public_key?: string | null
          refresh_token?: string | null
          tenant_id: string
          token_expires_at?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string | null
          connected_via?: string | null
          created_at?: string
          environment?: string
          id?: string
          is_connected?: boolean
          mp_user_id?: string | null
          oauth_return_origin?: string | null
          oauth_state?: string | null
          oauth_state_expires_at?: string | null
          online_enabled?: boolean
          public_key?: string | null
          refresh_token?: string | null
          tenant_id?: string
          token_expires_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mercadopago_accounts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      mercadopago_payments: {
        Row: {
          amount_cents: number
          created_at: string
          id: string
          kind: string
          method: string
          mp_payment_id: string | null
          order_id: string | null
          paid_at: string | null
          payload: NonNullable<Json>
          scope: string
          service_fee_breakdown: Json | null
          status: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          id?: string
          kind: string
          method: string
          mp_payment_id?: string | null
          order_id?: string | null
          paid_at?: string | null
          payload?: NonNullable<Json>
          scope: string
          service_fee_breakdown?: Json | null
          status?: string
          tenant_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          id?: string
          kind?: string
          method?: string
          mp_payment_id?: string | null
          order_id?: string | null
          paid_at?: string | null
          payload?: NonNullable<Json>
          scope?: string
          service_fee_breakdown?: Json | null
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mercadopago_payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mercadopago_payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_cancellation_requests: {
        Row: {
          created_at: string
          guest_id: string
          id: string
          order_id: string
          reason: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          table_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guest_id: string
          id?: string
          order_id: string
          reason: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          table_id: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          guest_id?: string
          id?: string
          order_id?: string
          reason?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          table_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_cancellation_requests_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "table_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_cancellation_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_cancellation_requests_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_cancellation_requests_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_cancellation_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_item_costs: {
        Row: {
          order_item_id: string
          tenant_id: string
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          order_item_id: string
          tenant_id: string
          unit_cost: number
        }
        Update: {
          order_item_id?: string
          tenant_id?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_item_costs_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: true
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_costs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_item_splits: {
        Row: {
          amount_cents: number | null
          created_at: string
          guest_id: string
          id: string
          order_item_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number | null
          created_at?: string
          guest_id: string
          id?: string
          order_item_id: string
          tenant_id?: string
        }
        Update: {
          amount_cents?: number | null
          created_at?: string
          guest_id?: string
          id?: string
          order_item_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_item_splits_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "table_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_splits_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_splits_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          guest_id: string | null
          id: string
          menu_item_id: string
          notes: string | null
          order_id: string
          quantity: number
          tenant_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          guest_id?: string | null
          id?: string
          menu_item_id: string
          notes?: string | null
          order_id: string
          quantity?: number
          tenant_id?: string
          unit_price: number
        }
        Update: {
          guest_id?: string | null
          id?: string
          menu_item_id?: string
          notes?: string | null
          order_id?: string
          quantity?: number
          tenant_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "table_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          client_request_id: string | null
          created_at: string
          id: string
          order_number: number
          payment_method: string | null
          served_by: string | null
          service_fee_rate: number
          status: Database["public"]["Enums"]["order_status"]
          table_name: string
          tenant_id: string
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_request_id?: string | null
          created_at?: string
          id?: string
          order_number?: number
          payment_method?: string | null
          served_by?: string | null
          service_fee_rate?: number
          status?: Database["public"]["Enums"]["order_status"]
          table_name: string
          tenant_id?: string
          total?: number
          updated_at?: string
        }
        Update: {
          client_request_id?: string | null
          created_at?: string
          id?: string
          order_number?: number
          payment_method?: string | null
          served_by?: string | null
          service_fee_rate?: number
          status?: Database["public"]["Enums"]["order_status"]
          table_name?: string
          tenant_id?: string
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_served_by_fkey"
            columns: ["served_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          asaas_payment_id: string | null
          billing_type: string
          created_at: string
          id: string
          net_value: number | null
          order_id: string | null
          payment_status: string
          pix_copy_paste: string | null
          pix_qr_code: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          asaas_payment_id?: string | null
          billing_type: string
          created_at?: string
          id?: string
          net_value?: number | null
          order_id?: string | null
          payment_status?: string
          pix_copy_paste?: string | null
          pix_qr_code?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          asaas_payment_id?: string | null
          billing_type?: string
          created_at?: string
          id?: string
          net_value?: number | null
          order_id?: string | null
          payment_status?: string
          pix_copy_paste?: string | null
          pix_qr_code?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          ai_monthly_limit: number
          created_at: string
          description: string
          has_ai: boolean
          has_fiscal: boolean
          has_instagram: boolean
          has_stock: boolean
          id: string
          name: string
          price_cents: number
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_monthly_limit?: number
          created_at?: string
          description?: string
          has_ai?: boolean
          has_fiscal?: boolean
          has_instagram?: boolean
          has_stock?: boolean
          id: string
          name: string
          price_cents: number
          sort_order: number
          updated_at?: string
        }
        Update: {
          ai_monthly_limit?: number
          created_at?: string
          description?: string
          has_ai?: boolean
          has_fiscal?: boolean
          has_instagram?: boolean
          has_stock?: boolean
          id?: string
          name?: string
          price_cents?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      platform_subscription: {
        Row: {
          blocked: boolean
          checked_at: string | null
          id: boolean
          next_due_at: string | null
          overdue_count: number
          pix_paid_until: string | null
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          blocked?: boolean
          checked_at?: string | null
          id?: boolean
          next_due_at?: string | null
          overdue_count?: number
          pix_paid_until?: string | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Update: {
          blocked?: boolean
          checked_at?: string | null
          id?: boolean
          next_due_at?: string | null
          overdue_count?: number
          pix_paid_until?: string | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      product_ingredients: {
        Row: {
          created_at: string
          custom_name: string | null
          id: string
          ingredient_id: string | null
          product_id: string
          quantity: number
          tenant_id: string
          total_cost: number | null
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          custom_name?: string | null
          id?: string
          ingredient_id?: string | null
          product_id: string
          quantity: number
          tenant_id: string
          total_cost?: never
          unit_cost?: number
        }
        Update: {
          created_at?: string
          custom_name?: string | null
          id?: string
          ingredient_id?: string | null
          product_id?: string
          quantity?: number
          tenant_id?: string
          total_cost?: never
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_ingredients_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_ingredients_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_ingredients_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      product_pricing: {
        Row: {
          cost_price: number
          product_id: string
          profit_margin_percent: number | null
          target_cmv_percent: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cost_price?: number
          product_id: string
          profit_margin_percent?: number | null
          target_cmv_percent?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          cost_price?: number
          product_id?: string
          profit_margin_percent?: number | null
          target_cmv_percent?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_pricing_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_pricing_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string
          id: string
          show_training_on_start: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string
          id: string
          show_training_on_start?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          full_name?: string
          id?: string
          show_training_on_start?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      recipe_items: {
        Row: {
          created_at: string
          id: string
          ingredient_id: string
          menu_item_id: string
          quantity_used: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          ingredient_id: string
          menu_item_id: string
          quantity_used?: number
          tenant_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          ingredient_id?: string
          menu_item_id?: string
          quantity_used?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_items_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_items_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          created_at: string
          id: string
          ingredient_id: string
          order_id: string | null
          quantity: number
          reason: string | null
          tenant_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          ingredient_id: string
          order_id?: string | null
          quantity: number
          reason?: string | null
          tenant_id: string
          type: string
        }
        Update: {
          created_at?: string
          id?: string
          ingredient_id?: string
          order_id?: string | null
          quantity?: number
          reason?: string | null
          tenant_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      table_guests: {
        Row: {
          canonical_guest_id: string | null
          created_at: string
          id: string
          name: string
          phone: string
          session_token: string
          table_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          canonical_guest_id?: string | null
          created_at?: string
          id?: string
          name?: string
          phone?: string
          session_token?: string
          table_id: string
          tenant_id?: string
        }
        Update: {
          canonical_guest_id?: string | null
          created_at?: string
          id?: string
          name?: string
          phone?: string
          session_token?: string
          table_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "table_guests_canonical_guest_id_fkey"
            columns: ["canonical_guest_id"]
            isOneToOne: false
            referencedRelation: "table_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "table_guests_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "table_guests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tables: {
        Row: {
          assigned_waiter_id: string | null
          bill_session_id: string
          bill_started_at: string | null
          capacity: number
          created_at: string
          current_order_id: string | null
          id: string
          name: string
          position_x: number
          position_y: number
          qr_token: string
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_waiter_id?: string | null
          bill_session_id?: string
          bill_started_at?: string | null
          capacity?: number
          created_at?: string
          current_order_id?: string | null
          id?: string
          name: string
          position_x?: number
          position_y?: number
          qr_token?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Update: {
          assigned_waiter_id?: string | null
          bill_session_id?: string
          bill_started_at?: string | null
          capacity?: number
          created_at?: string
          current_order_id?: string | null
          id?: string
          name?: string
          position_x?: number
          position_y?: number
          qr_token?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tables_current_order_id_fkey"
            columns: ["current_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tables_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_certificates: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          password_encrypted: string
          subject_name: string | null
          tenant_id: string
          updated_at: string
          uploaded_by: string | null
          valid_from: string | null
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_path: string
          password_encrypted: string
          subject_name?: string | null
          tenant_id: string
          updated_at?: string
          uploaded_by?: string | null
          valid_from?: string | null
          valid_until: string
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          password_encrypted?: string
          subject_name?: string | null
          tenant_id?: string
          updated_at?: string
          uploaded_by?: string | null
          valid_from?: string | null
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_certificates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_members: {
        Row: {
          created_at: string
          id: string
          role: string
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: string
          tenant_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_members_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_payment_credentials: {
        Row: {
          has_infinitepay_client_secret: boolean | null
          has_stripe_secret_key: boolean | null
          has_stripe_webhook_secret: boolean | null
          infinitepay_client_id: string | null
          infinitepay_client_secret: string | null
          infinitepay_handle: string | null
          stripe_publishable_key: string | null
          stripe_secret_key: string | null
          stripe_webhook_secret: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          has_infinitepay_client_secret?: never
          has_stripe_secret_key?: never
          has_stripe_webhook_secret?: never
          infinitepay_client_id?: string | null
          infinitepay_client_secret?: string | null
          infinitepay_handle?: string | null
          stripe_publishable_key?: string | null
          stripe_secret_key?: string | null
          stripe_webhook_secret?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          has_infinitepay_client_secret?: never
          has_stripe_secret_key?: never
          has_stripe_webhook_secret?: never
          infinitepay_client_id?: string | null
          infinitepay_client_secret?: string | null
          infinitepay_handle?: string | null
          stripe_publishable_key?: string | null
          stripe_secret_key?: string | null
          stripe_webhook_secret?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_payment_credentials_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_subscriptions: {
        Row: {
          billing_cycle: string
          blocked: boolean
          checked_at: string | null
          next_due_at: string | null
          overdue_count: number
          pix_paid_until: string | null
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          billing_cycle?: string
          blocked?: boolean
          checked_at?: string | null
          next_due_at?: string | null
          overdue_count?: number
          pix_paid_until?: string | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          billing_cycle?: string
          blocked?: boolean
          checked_at?: string | null
          next_due_at?: string | null
          overdue_count?: number
          pix_paid_until?: string | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_subscriptions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          accepts_card_stripe: boolean
          accepts_cash_or_pos: boolean
          accepts_pix_infinitepay: boolean
          address: string | null
          address_reference: string | null
          asaas_account_id: string | null
          asaas_customer_id: string | null
          asaas_subscription_id: string | null
          asaas_wallet_id: string | null
          banner_url: string | null
          created_at: string
          description: string | null
          document: string | null
          id: string
          is_active: boolean
          is_open: boolean
          legal_name: string | null
          logo_url: string | null
          min_order_amount: number
          name: string
          opening_hours: NonNullable<Json>
          phone: string | null
          pix_key: string | null
          plan_tier: string | null
          prep_time_minutes: number | null
          primary_color: string | null
          service_fee_percent: number
          slug: string
          subscription_status: string
          trial_ends_at: string | null
          updated_at: string
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          accepts_card_stripe?: boolean
          accepts_cash_or_pos?: boolean
          accepts_pix_infinitepay?: boolean
          address?: string | null
          address_reference?: string | null
          asaas_account_id?: string | null
          asaas_customer_id?: string | null
          asaas_subscription_id?: string | null
          asaas_wallet_id?: string | null
          banner_url?: string | null
          created_at?: string
          description?: string | null
          document?: string | null
          id?: string
          is_active?: boolean
          is_open?: boolean
          legal_name?: string | null
          logo_url?: string | null
          min_order_amount?: number
          name: string
          opening_hours?: NonNullable<Json>
          phone?: string | null
          pix_key?: string | null
          plan_tier?: string | null
          prep_time_minutes?: number | null
          primary_color?: string | null
          service_fee_percent?: number
          slug: string
          subscription_status?: string
          trial_ends_at?: string | null
          updated_at?: string
          zip_code?: string | null
        }
        Update: {
          accepts_card_stripe?: boolean
          accepts_cash_or_pos?: boolean
          accepts_pix_infinitepay?: boolean
          address?: string | null
          address_reference?: string | null
          asaas_account_id?: string | null
          asaas_customer_id?: string | null
          asaas_subscription_id?: string | null
          asaas_wallet_id?: string | null
          banner_url?: string | null
          created_at?: string
          description?: string | null
          document?: string | null
          id?: string
          is_active?: boolean
          is_open?: boolean
          legal_name?: string | null
          logo_url?: string | null
          min_order_amount?: number
          name?: string
          opening_hours?: NonNullable<Json>
          phone?: string | null
          pix_key?: string | null
          plan_tier?: string | null
          prep_time_minutes?: number | null
          primary_color?: string | null
          service_fee_percent?: number
          slug?: string
          subscription_status?: string
          trial_ends_at?: string | null
          updated_at?: string
          zip_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenants_plan_tier_fkey"
            columns: ["plan_tier"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      waiter_calls: {
        Row: {
          assigned_waiter_id: string | null
          created_at: string
          guest_id: string | null
          guest_name: string
          id: string
          reason: string
          resolved_at: string | null
          status: string
          table_id: string
          table_name: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_waiter_id?: string | null
          created_at?: string
          guest_id?: string | null
          guest_name?: string
          id?: string
          reason?: string
          resolved_at?: string | null
          status?: string
          table_id: string
          table_name: string
          tenant_id?: string
        }
        Update: {
          assigned_waiter_id?: string | null
          created_at?: string
          guest_id?: string | null
          guest_name?: string
          id?: string
          reason?: string
          resolved_at?: string | null
          status?: string
          table_id?: string
          table_name?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waiter_calls_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "table_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiter_calls_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiter_calls_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      waitlist_entries: {
        Row: {
          client_request_id: string
          created_at: string
          id: string
          name: string
          notified_at: string | null
          notified_table_id: string | null
          notified_table_name: string | null
          party_size: number
          phone: string
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_request_id: string
          created_at?: string
          id?: string
          name: string
          notified_at?: string | null
          notified_table_id?: string | null
          notified_table_name?: string | null
          party_size: number
          phone: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          client_request_id?: string
          created_at?: string
          id?: string
          name?: string
          notified_at?: string | null
          notified_table_id?: string | null
          notified_table_name?: string | null
          party_size?: number
          phone?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_entries_notified_table_id_fkey"
            columns: ["notified_table_id"]
            isOneToOne: false
            referencedRelation: "tables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_entries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _place_order: {
        Args: {
          _client_request_id: string
          _guest_id?: string
          _items: Json
          _table_name: string
          _tenant: string
        }
        Returns: Json
      }
      active_tenant_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      admin_tenant_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      ai_month_start: { Args: Record<PropertyKey, never>; Returns: string }
      allocate_service_fee: {
        Args: { _fee: number; _weights: Json }
        Returns: Json
      }
      confirm_guest_cash: {
        Args: { _charge_id: string; _received_cents: number }
        Returns: Json
      }
      consume_ai_use: {
        Args: { _kind: string; _tenant_id: string; _user_id: string }
        Returns: Json
      }
      create_tenant_with_owner: {
        Args: { _name: string; _service_fee_percent?: number; _slug: string }
        Returns: string
      }
      dispatch_waitlist: { Args: { _tenant_id: string }; Returns: undefined }
      feature_tenant_ids: { Args: { _feature: string }; Returns: string[] }
      get_ai_usage: { Args: { _tenant_id: string }; Returns: Json }
      get_certificate_status: { Args: { _tenant_id: string }; Returns: Json }
      get_guest_order_cancellations: {
        Args: { _table_id: string; _token: string }
        Returns: Json
      }
      get_order_public: { Args: { _id: string }; Returns: Json }
      get_payment_session: { Args: { _session_id: string }; Returns: string }
      get_profitability_report: {
        Args: { _from: string; _tenant_id: string; _to: string }
        Returns: Json
      }
      get_public_events: { Args: { _tenant_id: string }; Returns: Json }
      get_public_settings: { Args: { _tenant_id: string }; Returns: Json }
      get_qr_guests: { Args: { _qr_token: string }; Returns: Json }
      get_qr_orders: {
        Args: { _guest_token?: string; _qr_token: string }
        Returns: Json
      }
      get_qr_splits: { Args: { _qr_token: string }; Returns: Json }
      get_qr_waiter_call: { Args: { _qr_token: string }; Returns: string }
      get_table_bill: {
        Args: { _table_id: string; _token?: string }
        Returns: Json
      }
      get_table_public: { Args: { _id: string }; Returns: Json }
      get_tenant_mercadopago: { Args: { _tenant_id: string }; Returns: Json }
      get_tenant_payment_methods: {
        Args: { _tenant_id: string }
        Returns: Json
      }
      get_tenant_public: { Args: { _slug?: string }; Returns: Json }
      get_user_tenant_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      get_waiter_report: {
        Args: { _from: string; _tenant_id: string; _to: string }
        Returns: Json
      }
      get_waitlist_entry: {
        Args: { _request_id: string; _slug: string }
        Returns: Json
      }
      guest_by_token: {
        Args: { _table_id: string; _token: string }
        Returns: Json
      }
      guest_join: {
        Args: { _name: string; _phone: string; _table_id: string }
        Returns: Json
      }
      guest_request_order_cancellation: {
        Args: {
          _order_id: string
          _reason: string
          _table_id: string
          _token: string
        }
        Returns: Json
      }
      guest_set_item_shares: {
        Args: {
          _guests: string[]
          _item_id: string
          _mode?: string
          _table_id: string
          _token: string
        }
        Returns: boolean
      }
      guest_toggle_split: {
        Args: {
          _guest_id: string
          _order_item_id: string
          _table_id: string
          _token: string
        }
        Returns: boolean
      }
      guest_update_table: {
        Args: {
          _order_id?: string
          _status: string
          _table_id: string
          _token: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hours_open_at: {
        Args: { _hours: Json; _local: string }
        Returns: boolean
      }
      import_stock_purchase: {
        Args: { _items: Json; _tenant_id: string }
        Returns: Json
      }
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      join_waitlist: {
        Args: {
          _name: string
          _party_size: number
          _phone: string
          _request_id: string
          _slug: string
        }
        Returns: string
      }
      list_order_cancellations: { Args: { _tenant_id: string }; Returns: Json }
      list_table_cash_requests: { Args: { _table_id: string }; Returns: Json }
      order_cancellation_allowed: {
        Args: { _order_id: string; _table_id: string }
        Returns: boolean
      }
      order_waiter_id: {
        Args: { _actor: string; _table_name: string; _tenant_id: string }
        Returns: string
      }
      owner_tenant_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      public_order_block: {
        Args: { _tenant_id: string; _total: number }
        Returns: string
      }
      qr_call_waiter: {
        Args: { _guest_token: string; _qr_token: string }
        Returns: string
      }
      qr_cancel_waiter_call: {
        Args: { _guest_token: string; _qr_token: string }
        Returns: boolean
      }
      refresh_product_pricing: {
        Args: { _product_id: string }
        Returns: undefined
      }
      register_stock_entry: {
        Args: {
          _ingredient_id: string
          _quantity: number
          _reason?: string
          _unit_cost?: number
        }
        Returns: number
      }
      request_guest_cash: {
        Args: { _table_id: string; _token: string }
        Returns: string
      }
      reserve_guest_payment: {
        Args: { _method: string; _table_id: string; _token: string }
        Returns: Json
      }
      resolve_order_cancellation: {
        Args: { _approve: boolean; _request_id: string }
        Returns: string
      }
      save_product_recipe: {
        Args: {
          _items: Json
          _product_id: string
          _target_cmv_percent?: number
        }
        Returns: Json
      }
      set_tenant_payment_methods: {
        Args: {
          _card?: boolean
          _cash?: boolean
          _pix?: boolean
          _tenant_id: string
        }
        Returns: Json
      }
      set_waitlist_status: {
        Args: { _entry_id: string; _status: string; _tenant_id: string }
        Returns: boolean
      }
      settle_guest_bill: { Args: { _charge_id: string }; Returns: undefined }
      staff_assign_entire_bill: {
        Args: { _guest_id: string; _table_id: string }
        Returns: boolean
      }
      staff_join_waitlist: {
        Args: {
          _name: string
          _party_size: number
          _phone: string
          _request_id: string
          _tenant_id: string
        }
        Returns: string
      }
      staff_set_item_shares: {
        Args: {
          _item_id: string
          _mode?: string
          _shares: Json
          _table_id: string
        }
        Returns: boolean
      }
      submit_order: {
        Args: {
          _client_request_id: string
          _items: Json
          _table_name: string
          _tenant_id: string
        }
        Returns: Json
      }
      submit_public_order: {
        Args: {
          _client_request_id: string
          _items: Json
          _slug: string
          _table_name?: string
        }
        Returns: Json
      }
      submit_qr_order: {
        Args: {
          _client_request_id: string
          _guest_token?: string
          _items: Json
          _qr_token: string
        }
        Returns: Json
      }
      table_bill_item_parts: {
        Args: { _table_id: string }
        Returns: {
          cents: number
          fixed: boolean
          item_id: string
          n: number
          order_id: string
          part: number
          recipient: string
        }[]
      }
      table_bill_locked: { Args: { _table_id: string }; Returns: boolean }
      table_bill_shares: { Args: { _table_id: string }; Returns: Json }
      table_bill_snapshot: { Args: { _table_id: string }; Returns: Json }
      tenant_has_feature: {
        Args: { _feature: string; _tenant_id: string }
        Returns: boolean
      }
      tenant_is_open: { Args: { _tenant_id: string }; Returns: boolean }
      tenant_peer_user_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      tenant_trial_expired: { Args: { _tenant_id: string }; Returns: boolean }
      update_tenant_settings: {
        Args: { _data: Json; _tenant_id: string }
        Returns: undefined
      }
      user_tenant_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      waitlist_staff_tenant_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
    }
    Enums: {
      app_role: "admin" | "caixa" | "garcom" | "owner" | "cozinha" | "bar"
      menu_category:
        | "bebidas"
        | "drinks"
        | "petiscos"
        | "pratos"
        | "sobremesas"
        | "hamburgueres"
        | "pizzas"
        | "sorvetes"
        | "doces"
        | "bolos"
      order_status: "novo" | "preparando" | "pronto" | "entregue" | "cancelado"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "caixa", "garcom", "owner", "cozinha", "bar"],
      menu_category: [
        "bebidas",
        "drinks",
        "petiscos",
        "pratos",
        "sobremesas",
        "hamburgueres",
        "pizzas",
        "sorvetes",
        "doces",
        "bolos",
      ],
      order_status: ["novo", "preparando", "pronto", "entregue", "cancelado"],
    },
  },
} as const
