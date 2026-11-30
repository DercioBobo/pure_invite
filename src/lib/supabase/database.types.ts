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
    PostgrestVersion: "17.1"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      admins: {
        Row: { added_at: string; user_id: string }
        Insert: { added_at?: string; user_id: string }
        Update: { added_at?: string; user_id?: string }
        Relationships: []
      }
      designs: {
        Row: {
          created_at: string
          event_id: string
          fields: Json
          file_name: string | null
          height_pt: number
          id: string
          kind: string
          page_index: number
          storage_path: string | null
          updated_at: string
          version: number
          width_pt: number
        }
        Insert: {
          created_at?: string
          event_id: string
          fields?: Json
          file_name?: string | null
          height_pt: number
          id?: string
          kind: string
          page_index?: number
          storage_path?: string | null
          updated_at?: string
          version?: number
          width_pt: number
        }
        Update: {
          created_at?: string
          event_id?: string
          fields?: Json
          file_name?: string | null
          height_pt?: number
          id?: string
          kind?: string
          page_index?: number
          storage_path?: string | null
          updated_at?: string
          version?: number
          width_pt?: number
        }
        Relationships: [
          {
            foreignKeyName: "designs_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          created_at: string
          guest_columns: string[]
          id: string
          map_url: string | null
          name: string
          owner_id: string
          rsvp_deadline: string | null
          settings: Json
          starts_at: string | null
          status: string
          timezone: string
          type: string
          updated_at: string
          venue_address: string | null
          venue_name: string | null
        }
        Insert: {
          created_at?: string
          guest_columns?: string[]
          id?: string
          map_url?: string | null
          name: string
          owner_id?: string
          rsvp_deadline?: string | null
          settings?: Json
          starts_at?: string | null
          status?: string
          timezone?: string
          type?: string
          updated_at?: string
          venue_address?: string | null
          venue_name?: string | null
        }
        Update: {
          created_at?: string
          guest_columns?: string[]
          id?: string
          map_url?: string | null
          name?: string
          owner_id?: string
          rsvp_deadline?: string | null
          settings?: Json
          starts_at?: string | null
          status?: string
          timezone?: string
          type?: string
          updated_at?: string
          venue_address?: string | null
          venue_name?: string | null
        }
        Relationships: []
      }
      gift_picks: {
        Row: {
          event_id: string
          gift_id: string
          guest_id: string
          picked_at: string
          quantity: number
        }
        Insert: {
          event_id: string
          gift_id: string
          guest_id: string
          picked_at?: string
          quantity?: number
        }
        Update: {
          event_id?: string
          gift_id?: string
          guest_id?: string
          picked_at?: string
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "gift_picks_gift_id_event_id_fkey"
            columns: ["gift_id", "event_id"]
            isOneToOne: false
            referencedRelation: "gifts"
            referencedColumns: ["id", "event_id"]
          },
          {
            foreignKeyName: "gift_picks_guest_id_event_id_fkey"
            columns: ["guest_id", "event_id"]
            isOneToOne: false
            referencedRelation: "guests"
            referencedColumns: ["id", "event_id"]
          },
        ]
      }
      gifts: {
        Row: {
          created_at: string
          event_id: string
          id: string
          name: string
          note: string | null
          quantity: number | null
          sort_order: number
          updated_at: string
          url: string | null
        }
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          name: string
          note?: string | null
          quantity?: number | null
          sort_order?: number
          updated_at?: string
          url?: string | null
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          name?: string
          note?: string | null
          quantity?: number | null
          sort_order?: number
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gifts_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      guests: {
        Row: {
          created_at: string
          data: Json
          display_name: string
          email: string | null
          event_id: string
          id: string
          phone: string | null
          seats: number | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          data?: Json
          display_name?: string
          email?: string | null
          event_id: string
          id?: string
          phone?: string | null
          seats?: number | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          data?: Json
          display_name?: string
          email?: string | null
          event_id?: string
          id?: string
          phone?: string | null
          seats?: number | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      invites: {
        Row: {
          created_at: string
          event_id: string
          guest_id: string
          id: string
          opened_at: string | null
          status: string
          token_hash: string
          token_version: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          event_id: string
          guest_id: string
          id?: string
          opened_at?: string | null
          status?: string
          token_hash: string
          token_version?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          guest_id?: string
          id?: string
          opened_at?: string | null
          status?: string
          token_hash?: string
          token_version?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invites_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invites_guest_id_event_id_fkey"
            columns: ["guest_id", "event_id"]
            isOneToOne: false
            referencedRelation: "guests"
            referencedColumns: ["id", "event_id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          locale: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id: string
          locale?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          locale?: string
          updated_at?: string
        }
        Relationships: []
      }
      rsvp_history: {
        Row: {
          at: string
          companions: number
          event_id: string
          guest_id: string
          id: number
          response: string
          source: string
        }
        Insert: {
          at?: string
          companions: number
          event_id: string
          guest_id: string
          id?: never
          response: string
          source: string
        }
        Update: {
          at?: string
          companions?: number
          event_id?: string
          guest_id?: string
          id?: never
          response?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "rsvp_history_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rsvp_history_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "guests"
            referencedColumns: ["id"]
          },
        ]
      }
      rsvps: {
        Row: {
          companions: number
          dietary: string | null
          event_id: string
          guest_id: string
          id: string
          message: string | null
          responded_at: string
          response: string
          source: string
          updated_at: string
        }
        Insert: {
          companions?: number
          dietary?: string | null
          event_id: string
          guest_id: string
          id?: string
          message?: string | null
          responded_at?: string
          response: string
          source?: string
          updated_at?: string
        }
        Update: {
          companions?: number
          dietary?: string | null
          event_id?: string
          guest_id?: string
          id?: string
          message?: string | null
          responded_at?: string
          response?: string
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rsvps_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rsvps_guest_id_event_id_fkey"
            columns: ["guest_id", "event_id"]
            isOneToOne: false
            referencedRelation: "guests"
            referencedColumns: ["id", "event_id"]
          },
        ]
      }
      templates: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          height_pt: number
          id: string
          kind: string
          name: string
          published: boolean
          sort_order: number
          storage_path: string
          thumb_path: string | null
          updated_at: string
          width_pt: number
        }
        Insert: {
          category?: string
          created_at?: string
          created_by?: string | null
          height_pt: number
          id?: string
          kind: string
          name: string
          published?: boolean
          sort_order?: number
          storage_path: string
          thumb_path?: string | null
          updated_at?: string
          width_pt: number
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          height_pt?: number
          id?: string
          kind?: string
          name?: string
          published?: boolean
          sort_order?: number
          storage_path?: string
          thumb_path?: string | null
          updated_at?: string
          width_pt?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      gifts_by_token: { Args: { p_token: string }; Returns: Json }
      invite_by_token: { Args: { p_token: string }; Returns: Json }
      is_admin: { Args: never; Returns: boolean }
      pick_gift: {
        Args: { p_gift_id: string; p_quantity: number; p_token: string }
        Returns: Json
      }
      mark_invite_opened: { Args: { p_token: string }; Returns: undefined }
      submit_rsvp: {
        Args: {
          p_companions?: number
          p_dietary?: string
          p_message?: string
          p_response: string
          p_token: string
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
