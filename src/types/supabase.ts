export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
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
      app_config: {
        Row: {
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      buds: {
        Row: {
          bud_id: string
          created_at: string
          name: string
          owner_id: string
        }
        Insert: {
          bud_id: string
          created_at?: string
          name: string
          owner_id: string
        }
        Update: {
          bud_id?: string
          created_at?: string
          name?: string
          owner_id?: string
        }
        Relationships: []
      }
      destinations: {
        Row: {
          created_at: string
          created_by: string
          id: string
          label: string
          lat: number
          lng: number
          member_id: string | null
          room_id: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          label?: string
          lat: number
          lng: number
          member_id?: string | null
          room_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          label?: string
          lat?: number
          lng?: number
          member_id?: string | null
          room_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "destinations_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "room_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "destinations_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      faces: {
        Row: {
          face: string
          photo: string | null
          user_id: string
          v: number
        }
        Insert: {
          face: string
          photo?: string | null
          user_id: string
          v: number
        }
        Update: {
          face?: string
          photo?: string | null
          user_id?: string
          v?: number
        }
        Relationships: []
      }
      push_outbox: {
        Row: {
          created_at: string
          id: string
          message: Json
          to_ids: string[]
        }
        Insert: {
          created_at?: string
          id?: string
          message: Json
          to_ids: string[]
        }
        Update: {
          created_at?: string
          id?: string
          message?: Json
          to_ids?: string[]
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      room_invites: {
        Row: {
          created_at: string
          dismissed_at: string | null
          from_id: string
          from_name: string
          id: string
          room_id: string
          to_id: string
        }
        Insert: {
          created_at?: string
          dismissed_at?: string | null
          from_id: string
          from_name: string
          id?: string
          room_id: string
          to_id: string
        }
        Update: {
          created_at?: string
          dismissed_at?: string | null
          from_id?: string
          from_name?: string
          id?: string
          room_id?: string
          to_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_invites_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      room_members: {
        Row: {
          arrived_at: string | null
          car_id: string | null
          car_role: string | null
          display_name: string
          id: string
          is_cohost: boolean
          joined_at: string
          kicked: boolean
          last_heading: number | null
          last_lat: number | null
          last_lng: number | null
          last_seen_at: string | null
          last_speed: number | null
          left_at: string | null
          role: string
          room_id: string
          sharing: boolean
          sos_at: string | null
          status: Json | null
          user_id: string
          via_web: boolean
        }
        Insert: {
          arrived_at?: string | null
          car_id?: string | null
          car_role?: string | null
          display_name: string
          id?: string
          is_cohost?: boolean
          joined_at?: string
          kicked?: boolean
          last_heading?: number | null
          last_lat?: number | null
          last_lng?: number | null
          last_seen_at?: string | null
          last_speed?: number | null
          left_at?: string | null
          role?: string
          room_id: string
          sharing?: boolean
          sos_at?: string | null
          status?: Json | null
          user_id: string
          via_web?: boolean
        }
        Update: {
          arrived_at?: string | null
          car_id?: string | null
          car_role?: string | null
          display_name?: string
          id?: string
          is_cohost?: boolean
          joined_at?: string
          kicked?: boolean
          last_heading?: number | null
          last_lat?: number | null
          last_lng?: number | null
          last_seen_at?: string | null
          last_speed?: number | null
          left_at?: string | null
          role?: string
          room_id?: string
          sharing?: boolean
          sos_at?: string | null
          status?: Json | null
          user_id?: string
          via_web?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "room_members_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      rooms: {
        Row: {
          cars: Json
          code: string
          created_at: string
          current_stop_idx: number | null
          ended_at: string | null
          expires_at: string | null
          host_id: string
          id: string
          itinerary: Json
          kind: string
          leader_id: string | null
          locked: boolean
          mode: string
          name: string
          settings: Json
          status: string
          stop: Json | null
          traveler_limit: number
        }
        Insert: {
          cars?: Json
          code: string
          created_at?: string
          current_stop_idx?: number | null
          ended_at?: string | null
          expires_at?: string | null
          host_id: string
          id?: string
          itinerary?: Json
          kind?: string
          leader_id?: string | null
          locked?: boolean
          mode?: string
          name: string
          settings?: Json
          status?: string
          stop?: Json | null
          traveler_limit?: number
        }
        Update: {
          cars?: Json
          code?: string
          created_at?: string
          current_stop_idx?: number | null
          ended_at?: string | null
          expires_at?: string | null
          host_id?: string
          id?: string
          itinerary?: Json
          kind?: string
          leader_id?: string | null
          locked?: boolean
          mode?: string
          name?: string
          settings?: Json
          status?: string
          stop?: Json | null
          traveler_limit?: number
        }
        Relationships: []
      }
      route_cache: {
        Row: {
          expires_at: string
          key: string
          route: Json
        }
        Insert: {
          expires_at: string
          key: string
          route: Json
        }
        Update: {
          expires_at?: string
          key?: string
          route?: Json
        }
        Relationships: []
      }
      trip_photo_reports: {
        Row: {
          created_at: string
          photo_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          photo_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          photo_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_photo_reports_photo_id_fkey"
            columns: ["photo_id"]
            isOneToOne: false
            referencedRelation: "trip_photos"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_photos: {
        Row: {
          by_name: string
          created_at: string
          h: number
          id: string
          ready: boolean
          room_id: string
          user_id: string
          w: number
        }
        Insert: {
          by_name: string
          created_at?: string
          h: number
          id: string
          ready?: boolean
          room_id: string
          user_id: string
          w: number
        }
        Update: {
          by_name?: string
          created_at?: string
          h?: number
          id?: string
          ready?: boolean
          room_id?: string
          user_id?: string
          w?: number
        }
        Relationships: [
          {
            foreignKeyName: "trip_photos_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_bud: { Args: { p_user_id: string }; Returns: Json }
      add_event_car: {
        Args: { p_name: string; p_room_id: string }
        Returns: Json
      }
      add_event_stop: {
        Args: {
          p_at?: string
          p_label: string
          p_lat: number
          p_lng: number
          p_room_id: string
        }
        Returns: Json
      }
      add_trip_photo: {
        Args: { p_h: number; p_id: string; p_room_id: string; p_w: number }
        Returns: Json
      }
      clear_destination: {
        Args: { p_member_id?: string; p_room_id: string }
        Returns: Json
      }
      clear_stale_positions: { Args: never; Returns: undefined }
      clear_stop: { Args: { p_room_id: string }; Returns: Json }
      create_room: {
        Args: {
          p_display_name: string
          p_expires_at?: string
          p_mode?: string
          p_name: string
          p_settings?: Json
          p_traveler_limit?: number
        }
        Returns: Json
      }
      delete_my_data: { Args: never; Returns: Json }
      dismiss_invite: { Args: { p_invite_id: string }; Returns: Json }
      distance_m: {
        Args: { lat1: number; lat2: number; lng1: number; lng2: number }
        Returns: number
      }
      end_room: { Args: { p_room_id: string }; Returns: Json }
      finish_trip_photo: { Args: { p_id: string }; Returns: Json }
      generate_room_code: { Args: never; Returns: string }
      get_faces: { Args: { p_have: Json }; Returns: Json }
      get_room_snapshot: { Args: { p_room_id: string }; Returns: Json }
      invite_bud: {
        Args: { p_room_id: string; p_user_id: string }
        Returns: Json
      }
      is_room_member: { Args: { p_room_id: string }; Returns: boolean }
      is_room_topic_member: { Args: { p_topic: string }; Returns: boolean }
      is_room_topic_sender: { Args: { p_topic: string }; Returns: boolean }
      join_room: {
        Args: { p_code: string; p_display_name: string; p_role?: string }
        Returns: Json
      }
      kick_member: {
        Args: { p_room_id: string; p_user_id: string }
        Returns: Json
      }
      leave_room: { Args: { p_room_id: string }; Returns: Json }
      list_buds: { Args: never; Returns: Json }
      lock_room: {
        Args: { p_locked: boolean; p_room_id: string }
        Returns: Json
      }
      mark_arrived: { Args: { p_room_id: string }; Returns: Json }
      my_invites: { Args: never; Returns: Json }
      next_event_stop: {
        Args: { p_from_idx: number; p_room_id: string }
        Returns: Json
      }
      remove_bud: { Args: { p_user_id: string }; Returns: Json }
      remove_event_car: {
        Args: { p_car_id: string; p_room_id: string }
        Returns: Json
      }
      remove_event_stop: {
        Args: { p_idx: number; p_room_id: string }
        Returns: Json
      }
      remove_trip_photo: { Args: { p_id: string }; Returns: Json }
      report_trip_photo: { Args: { p_id: string }; Returns: Json }
      save_face: { Args: { p_face: string; p_photo?: string }; Returns: Json }
      save_push_token: { Args: { p_token: string }; Returns: Json }
      set_cohost: {
        Args: { p_on: boolean; p_room_id: string; p_user_id: string }
        Returns: Json
      }
      set_destination: {
        Args: {
          p_label?: string
          p_lat: number
          p_lng: number
          p_member_id?: string
          p_room_id: string
        }
        Returns: Json
      }
      set_event_stop_time: {
        Args: { p_at?: string; p_idx: number; p_room_id: string }
        Returns: Json
      }
      set_expiry: {
        Args: { p_expires_at?: string; p_room_id: string }
        Returns: Json
      }
      set_leader: {
        Args: { p_room_id: string; p_user_id: string }
        Returns: Json
      }
      set_member_car: {
        Args: {
          p_car_id?: string
          p_driver?: boolean
          p_room_id: string
          p_user_id: string
        }
        Returns: Json
      }
      set_mode: {
        Args: { p_mode: string; p_room_id: string; p_settings?: Json }
        Returns: Json
      }
      set_sharing: {
        Args: { p_room_id: string; p_sharing: boolean }
        Returns: Json
      }
      set_sos: { Args: { p_active: boolean; p_room_id: string }; Returns: Json }
      set_status: { Args: { p_room_id: string; p_status: Json }; Returns: Json }
      set_stop: {
        Args: {
          p_label?: string
          p_lat: number
          p_lng: number
          p_room_id: string
        }
        Returns: Json
      }
      start_event: {
        Args: {
          p_at?: string
          p_label: string
          p_lat: number
          p_lng: number
          p_room_id: string
        }
        Returns: Json
      }
      take_photo_trash: { Args: { p_done?: string[] }; Returns: string[] }
      trip_album: { Args: { p_room_id: string }; Returns: Json }
      trip_photo_access: {
        Args: { p_path: string; p_write: boolean }
        Returns: boolean
      }
      update_last_seen: {
        Args: {
          p_heading?: number
          p_lat: number
          p_lng: number
          p_room_id: string
          p_speed?: number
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

