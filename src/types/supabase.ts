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
      assistant_action: {
        Row: {
          before: Json | null
          conversation_id: string
          created_at: string
          decided_at: string | null
          expires_at: string
          id: string
          kind: string
          payload: Json
          pizzeria_id: string
          preview: Json
          result: Json | null
          status: string
          target_key: string
          tool_use_id: string
          turn_id: string
          user_id: string
        }
        Insert: {
          before?: Json | null
          conversation_id: string
          created_at?: string
          decided_at?: string | null
          expires_at?: string
          id?: string
          kind: string
          payload: Json
          pizzeria_id: string
          preview: Json
          result?: Json | null
          status?: string
          target_key: string
          tool_use_id: string
          turn_id: string
          user_id: string
        }
        Update: {
          before?: Json | null
          conversation_id?: string
          created_at?: string
          decided_at?: string | null
          expires_at?: string
          id?: string
          kind?: string
          payload?: Json
          pizzeria_id?: string
          preview?: Json
          result?: Json | null
          status?: string
          target_key?: string
          tool_use_id?: string
          turn_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_action_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "assistant_conversation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistant_action_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistant_action_turn_id_fkey"
            columns: ["turn_id"]
            isOneToOne: false
            referencedRelation: "assistant_turn"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_conversation: {
        Row: {
          created_at: string
          id: string
          last_turn_at: string
          model: string
          pizzeria_id: string
          tenant_block: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          last_turn_at?: string
          model: string
          pizzeria_id: string
          tenant_block: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_turn_at?: string
          model?: string
          pizzeria_id?: string
          tenant_block?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_conversation_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_turn: {
        Row: {
          by_admin: boolean
          conversation_id: string
          cost_eur: number | null
          created_at: string
          display: Json
          error: string | null
          feedback: number | null
          finished_at: string | null
          id: string
          messages: Json
          page: string
          photos: Json
          pizzeria_id: string
          seq: number
          status: string
          usage: Json | null
          user_id: string
          user_text: string
        }
        Insert: {
          by_admin?: boolean
          conversation_id: string
          cost_eur?: number | null
          created_at?: string
          display?: Json
          error?: string | null
          feedback?: number | null
          finished_at?: string | null
          id?: string
          messages?: Json
          page?: string
          photos?: Json
          pizzeria_id: string
          seq: number
          status?: string
          usage?: Json | null
          user_id: string
          user_text?: string
        }
        Update: {
          by_admin?: boolean
          conversation_id?: string
          cost_eur?: number | null
          created_at?: string
          display?: Json
          error?: string | null
          feedback?: number | null
          finished_at?: string | null
          id?: string
          messages?: Json
          page?: string
          photos?: Json
          pizzeria_id?: string
          seq?: number
          status?: string
          usage?: Json | null
          user_id?: string
          user_text?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_turn_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "assistant_conversation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistant_turn_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_guideline: {
        Row: {
          body: string
          id: string
          position: number
          section: string
          title: string
        }
        Insert: {
          body: string
          id?: string
          position: number
          section: string
          title: string
        }
        Update: {
          body?: string
          id?: string
          position?: number
          section?: string
          title?: string
        }
        Relationships: []
      }
      blog_post: {
        Row: {
          author_name: string
          category: string
          content_html: string
          cover_image_alt: string
          cover_image_url: string | null
          created_at: string
          description: string
          id: string
          published_at: string | null
          reading_time_minutes: number
          related_slugs: string[]
          scheduled_at: string | null
          slug: string
          status: string
          tags: string[]
          title: string
          updated_at: string
        }
        Insert: {
          author_name?: string
          category?: string
          content_html?: string
          cover_image_alt?: string
          cover_image_url?: string | null
          created_at?: string
          description?: string
          id?: string
          published_at?: string | null
          reading_time_minutes?: number
          related_slugs?: string[]
          scheduled_at?: string | null
          slug: string
          status?: string
          tags?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          author_name?: string
          category?: string
          content_html?: string
          cover_image_alt?: string
          cover_image_url?: string | null
          created_at?: string
          description?: string
          id?: string
          published_at?: string | null
          reading_time_minutes?: number
          related_slugs?: string[]
          scheduled_at?: string | null
          slug?: string
          status?: string
          tags?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      blog_post_attachment: {
        Row: {
          created_at: string
          display_name: string
          file_name: string
          file_size: number
          file_url: string
          id: string
          mime_type: string
          post_id: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          display_name?: string
          file_name: string
          file_size?: number
          file_url: string
          id?: string
          mime_type?: string
          post_id: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          display_name?: string
          file_name?: string
          file_size?: number
          file_url?: string
          id?: string
          mime_type?: string
          post_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "blog_post_attachment_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "blog_post"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_archive: {
        Row: {
          byte_size: number
          content_sha256: string
          created_at: string
          entry_seq_from: number | null
          entry_seq_to: number | null
          id: string
          label: string
          period_end: string
          period_start: string
          pizzeria_id: string
          software_version: string
          storage_path: string
        }
        Insert: {
          byte_size: number
          content_sha256: string
          created_at?: string
          entry_seq_from?: number | null
          entry_seq_to?: number | null
          id?: string
          label: string
          period_end: string
          period_start: string
          pizzeria_id: string
          software_version: string
          storage_path: string
        }
        Update: {
          byte_size?: number
          content_sha256?: string
          created_at?: string
          entry_seq_from?: number | null
          entry_seq_to?: number | null
          id?: string
          label?: string
          period_end?: string
          period_start?: string
          pizzeria_id?: string
          software_version?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_archive_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_closure: {
        Row: {
          created_at: string
          entry_seq_from: number | null
          entry_seq_to: number | null
          grand_total_cents: number
          hash: string
          hash_prev: string | null
          id: string
          kind: string
          label: string
          payload_canon: string
          payment_lines: Json
          period_end: string
          period_start: string
          pizzeria_id: string
          seq: number
          ticket_count: number
          total_cents: number
          vat_lines: Json
        }
        Insert: {
          created_at?: string
          entry_seq_from?: number | null
          entry_seq_to?: number | null
          grand_total_cents: number
          hash: string
          hash_prev?: string | null
          id?: string
          kind: string
          label: string
          payload_canon: string
          payment_lines?: Json
          period_end: string
          period_start: string
          pizzeria_id: string
          seq: number
          ticket_count?: number
          total_cents?: number
          vat_lines?: Json
        }
        Update: {
          created_at?: string
          entry_seq_from?: number | null
          entry_seq_to?: number | null
          grand_total_cents?: number
          hash?: string
          hash_prev?: string | null
          id?: string
          kind?: string
          label?: string
          payload_canon?: string
          payment_lines?: Json
          period_end?: string
          period_start?: string
          pizzeria_id?: string
          seq?: number
          ticket_count?: number
          total_cents?: number
          vat_lines?: Json
        }
        Relationships: [
          {
            foreignKeyName: "cash_closure_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_entry: {
        Row: {
          cancels_entry_id: string | null
          created_at: string
          grand_total_cents: number
          hash: string
          hash_prev: string | null
          id: string
          items: Json
          mode: string | null
          operator: string
          order_id: string | null
          payload_canon: string
          payments: Json
          pizzeria_id: string
          seq: number
          software_version: string
          ticket_number: number | null
          total_cents: number
          type: string
          vat_lines: Json
        }
        Insert: {
          cancels_entry_id?: string | null
          created_at?: string
          grand_total_cents: number
          hash: string
          hash_prev?: string | null
          id?: string
          items?: Json
          mode?: string | null
          operator?: string
          order_id?: string | null
          payload_canon: string
          payments?: Json
          pizzeria_id: string
          seq: number
          software_version: string
          ticket_number?: number | null
          total_cents: number
          type: string
          vat_lines?: Json
        }
        Update: {
          cancels_entry_id?: string | null
          created_at?: string
          grand_total_cents?: number
          hash?: string
          hash_prev?: string | null
          id?: string
          items?: Json
          mode?: string | null
          operator?: string
          order_id?: string | null
          payload_canon?: string
          payments?: Json
          pizzeria_id?: string
          seq?: number
          software_version?: string
          ticket_number?: number | null
          total_cents?: number
          type?: string
          vat_lines?: Json
        }
        Relationships: [
          {
            foreignKeyName: "cash_entry_cancels_entry_id_fkey"
            columns: ["cancels_entry_id"]
            isOneToOne: false
            referencedRelation: "cash_entry"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_entry_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pizza_order"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_entry_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_event: {
        Row: {
          created_at: string
          detail: Json
          hash: string
          hash_prev: string | null
          id: string
          operator: string
          payload_canon: string
          pizzeria_id: string
          seq: number
          software_version: string
          type: string
        }
        Insert: {
          created_at?: string
          detail?: Json
          hash: string
          hash_prev?: string | null
          id?: string
          operator?: string
          payload_canon: string
          pizzeria_id: string
          seq: number
          software_version: string
          type: string
        }
        Update: {
          created_at?: string
          detail?: Json
          hash?: string
          hash_prev?: string | null
          id?: string
          operator?: string
          payload_canon?: string
          pizzeria_id?: string
          seq?: number
          software_version?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_event_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_register: {
        Row: {
          closure_last_hash: string | null
          closure_seq: number
          created_at: string
          entry_last_hash: string | null
          entry_seq: number
          event_last_hash: string | null
          event_seq: number
          grand_total_cents: number
          pizzeria_id: string
          ticket_seq: number
          updated_at: string
        }
        Insert: {
          closure_last_hash?: string | null
          closure_seq?: number
          created_at?: string
          entry_last_hash?: string | null
          entry_seq?: number
          event_last_hash?: string | null
          event_seq?: number
          grand_total_cents?: number
          pizzeria_id: string
          ticket_seq?: number
          updated_at?: string
        }
        Update: {
          closure_last_hash?: string | null
          closure_seq?: number
          created_at?: string
          entry_last_hash?: string | null
          entry_seq?: number
          event_last_hash?: string | null
          event_seq?: number
          grand_total_cents?: number
          pizzeria_id?: string
          ticket_seq?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_register_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: true
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      content_guideline: {
        Row: {
          body: string
          id: string
          position: number
          section: string
          title: string
        }
        Insert: {
          body: string
          id?: string
          position: number
          section: string
          title: string
        }
        Update: {
          body?: string
          id?: string
          position?: number
          section?: string
          title?: string
        }
        Relationships: []
      }
      content_post: {
        Row: {
          caption: string
          created_at: string
          fb_permalink: string | null
          fb_post_id: string | null
          format: string | null
          headline: string
          id: string
          ig_child_ids: Json | null
          ig_container_id: string | null
          ig_media_id: string | null
          notes: string | null
          permalink: string | null
          publish_at: string | null
          publish_error: string | null
          publish_state: string
          published_at: string | null
          scheduled_for: string
          slides: Json | null
          status: string
          storyboard: Json | null
          type_id: string
          updated_at: string
          visual_note: string | null
          visual_urls: Json
        }
        Insert: {
          caption?: string
          created_at?: string
          fb_permalink?: string | null
          fb_post_id?: string | null
          format?: string | null
          headline: string
          id?: string
          ig_child_ids?: Json | null
          ig_container_id?: string | null
          ig_media_id?: string | null
          notes?: string | null
          permalink?: string | null
          publish_at?: string | null
          publish_error?: string | null
          publish_state?: string
          published_at?: string | null
          scheduled_for: string
          slides?: Json | null
          status?: string
          storyboard?: Json | null
          type_id: string
          updated_at?: string
          visual_note?: string | null
          visual_urls?: Json
        }
        Update: {
          caption?: string
          created_at?: string
          fb_permalink?: string | null
          fb_post_id?: string | null
          format?: string | null
          headline?: string
          id?: string
          ig_child_ids?: Json | null
          ig_container_id?: string | null
          ig_media_id?: string | null
          notes?: string | null
          permalink?: string | null
          publish_at?: string | null
          publish_error?: string | null
          publish_state?: string
          published_at?: string | null
          scheduled_for?: string
          slides?: Json | null
          status?: string
          storyboard?: Json | null
          type_id?: string
          updated_at?: string
          visual_note?: string | null
          visual_urls?: Json
        }
        Relationships: [
          {
            foreignKeyName: "content_post_type_id_fkey"
            columns: ["type_id"]
            isOneToOne: false
            referencedRelation: "content_post_type"
            referencedColumns: ["id"]
          },
        ]
      }
      content_post_type: {
        Row: {
          background: string
          background_hex: string
          boostable: boolean
          caption_guidance: string
          carousel_structure: string
          copy_rules: string
          default_slides: Json
          examples: Json
          format: string
          id: string
          job: string
          label: string
          monthly_target: number
          position: number
          structure: string
          template_url: string | null
        }
        Insert: {
          background: string
          background_hex: string
          boostable?: boolean
          caption_guidance: string
          carousel_structure?: string
          copy_rules: string
          default_slides?: Json
          examples?: Json
          format: string
          id: string
          job: string
          label: string
          monthly_target: number
          position: number
          structure: string
          template_url?: string | null
        }
        Update: {
          background?: string
          background_hex?: string
          boostable?: boolean
          caption_guidance?: string
          carousel_structure?: string
          copy_rules?: string
          default_slides?: Json
          examples?: Json
          format?: string
          id?: string
          job?: string
          label?: string
          monthly_target?: number
          position?: number
          structure?: string
          template_url?: string | null
        }
        Relationships: []
      }
      device_session: {
        Row: {
          city: string | null
          country: string | null
          created_at: string
          id: string
          ip: string | null
          last_seen_at: string
          region: string | null
          revoked_at: string | null
          user_agent: string | null
          user_id: string
        }
        Insert: {
          city?: string | null
          country?: string | null
          created_at?: string
          id: string
          ip?: string | null
          last_seen_at?: string
          region?: string | null
          revoked_at?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          city?: string | null
          country?: string | null
          created_at?: string
          id?: string
          ip?: string | null
          last_seen_at?: string
          region?: string | null
          revoked_at?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      email_outbox: {
        Row: {
          attachments: Json
          attempts: number
          claimed_at: string | null
          created_at: string
          delivery_at: string | null
          delivery_detail: string | null
          delivery_status: string | null
          from_email: string | null
          html: string
          id: string
          last_error: string | null
          next_attempt_at: string
          reply_to: string | null
          resend_id: string | null
          sent_at: string | null
          status: string
          subject: string
          text_body: string
          to_email: string
        }
        Insert: {
          attachments?: Json
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          delivery_at?: string | null
          delivery_detail?: string | null
          delivery_status?: string | null
          from_email?: string | null
          html: string
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          reply_to?: string | null
          resend_id?: string | null
          sent_at?: string | null
          status?: string
          subject: string
          text_body: string
          to_email: string
        }
        Update: {
          attachments?: Json
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          delivery_at?: string | null
          delivery_detail?: string | null
          delivery_status?: string | null
          from_email?: string | null
          html?: string
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          reply_to?: string | null
          resend_id?: string | null
          sent_at?: string | null
          status?: string
          subject?: string
          text_body?: string
          to_email?: string
        }
        Relationships: []
      }
      email_send_slot: {
        Row: {
          id: number
          next_slot: string
        }
        Insert: {
          id: number
          next_slot?: string
        }
        Update: {
          id?: number
          next_slot?: string
        }
        Relationships: []
      }
      forum_ai_document: {
        Row: {
          content_hash: string
          embedding: string
          kind: string
          model: string
          ref_id: string
          updated_at: string
        }
        Insert: {
          content_hash: string
          embedding: string
          kind: string
          model?: string
          ref_id: string
          updated_at?: string
        }
        Update: {
          content_hash?: string
          embedding?: string
          kind?: string
          model?: string
          ref_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      forum_ai_query: {
        Row: {
          answer: Json | null
          created_at: string
          id: string
          ip_hash: string | null
          member_id: string | null
          normalized: string
          query: string
          sufficient: boolean | null
        }
        Insert: {
          answer?: Json | null
          created_at?: string
          id?: string
          ip_hash?: string | null
          member_id?: string | null
          normalized: string
          query: string
          sufficient?: boolean | null
        }
        Update: {
          answer?: Json | null
          created_at?: string
          id?: string
          ip_hash?: string | null
          member_id?: string | null
          normalized?: string
          query?: string
          sufficient?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "forum_ai_query_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "forum_member"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_category: {
        Row: {
          created_at: string
          description: string
          id: string
          intro: string
          is_locked: boolean
          last_post_at: string | null
          name: string
          position: number
          posts_count: number
          section: string
          slug: string
          topics_count: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string
          id: string
          intro?: string
          is_locked?: boolean
          last_post_at?: string | null
          name: string
          position?: number
          posts_count?: number
          section: string
          slug: string
          topics_count?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          intro?: string
          is_locked?: boolean
          last_post_at?: string | null
          name?: string
          position?: number
          posts_count?: number
          section?: string
          slug?: string
          topics_count?: number
          updated_at?: string
        }
        Relationships: []
      }
      forum_job_application: {
        Row: {
          candidate_email: string
          candidate_name: string
          candidate_phone: string | null
          created_at: string
          cv_path: string | null
          email_hash: string | null
          id: string
          ip_hash: string | null
          message: string
          offer_id: string
          status: string
        }
        Insert: {
          candidate_email: string
          candidate_name: string
          candidate_phone?: string | null
          created_at?: string
          cv_path?: string | null
          email_hash?: string | null
          id?: string
          ip_hash?: string | null
          message?: string
          offer_id: string
          status?: string
        }
        Update: {
          candidate_email?: string
          candidate_name?: string
          candidate_phone?: string | null
          created_at?: string
          cv_path?: string | null
          email_hash?: string | null
          id?: string
          ip_hash?: string | null
          message?: string
          offer_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_job_application_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "forum_job_offer"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_job_offer: {
        Row: {
          address_line: string | null
          applications_count: number
          city: string
          contact_email: string | null
          contact_mode: string
          contact_phone: string | null
          contract: string
          created_at: string
          department: string | null
          description_html: string
          description_text: string
          filled_at: string | null
          id: string
          logo_url: string | null
          member_id: string
          pizzeria_name: string
          pizzeria_website: string | null
          postal_code: string
          published_at: string
          reminder_sent_at: string | null
          role: string
          salary_gross: boolean
          salary_max: number | null
          salary_min: number | null
          salary_period: string
          search: unknown
          slug: string
          starts_at: string | null
          status: string
          title: string
          updated_at: string
          valid_through: string
          views_count: number
          work_time: string
        }
        Insert: {
          address_line?: string | null
          applications_count?: number
          city: string
          contact_email?: string | null
          contact_mode?: string
          contact_phone?: string | null
          contract: string
          created_at?: string
          department?: string | null
          description_html: string
          description_text?: string
          filled_at?: string | null
          id?: string
          logo_url?: string | null
          member_id: string
          pizzeria_name: string
          pizzeria_website?: string | null
          postal_code: string
          published_at?: string
          reminder_sent_at?: string | null
          role: string
          salary_gross?: boolean
          salary_max?: number | null
          salary_min?: number | null
          salary_period?: string
          search?: unknown
          slug: string
          starts_at?: string | null
          status?: string
          title: string
          updated_at?: string
          valid_through?: string
          views_count?: number
          work_time?: string
        }
        Update: {
          address_line?: string | null
          applications_count?: number
          city?: string
          contact_email?: string | null
          contact_mode?: string
          contact_phone?: string | null
          contract?: string
          created_at?: string
          department?: string | null
          description_html?: string
          description_text?: string
          filled_at?: string | null
          id?: string
          logo_url?: string | null
          member_id?: string
          pizzeria_name?: string
          pizzeria_website?: string | null
          postal_code?: string
          published_at?: string
          reminder_sent_at?: string | null
          role?: string
          salary_gross?: boolean
          salary_max?: number | null
          salary_min?: number | null
          salary_period?: string
          search?: unknown
          slug?: string
          starts_at?: string | null
          status?: string
          title?: string
          updated_at?: string
          valid_through?: string
          views_count?: number
          work_time?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_job_offer_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "forum_member"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_member: {
        Row: {
          avatar_url: string | null
          bio: string
          city: string
          created_at: string
          display_name: string
          id: string
          is_banned: boolean
          is_staff: boolean
          last_seen_at: string | null
          pizzeria_name: string
          posts_count: number
          topics_count: number
          updated_at: string
          user_id: string | null
          username: string
          website: string | null
        }
        Insert: {
          avatar_url?: string | null
          bio?: string
          city?: string
          created_at?: string
          display_name?: string
          id?: string
          is_banned?: boolean
          is_staff?: boolean
          last_seen_at?: string | null
          pizzeria_name?: string
          posts_count?: number
          topics_count?: number
          updated_at?: string
          user_id?: string | null
          username: string
          website?: string | null
        }
        Update: {
          avatar_url?: string | null
          bio?: string
          city?: string
          created_at?: string
          display_name?: string
          id?: string
          is_banned?: boolean
          is_staff?: boolean
          last_seen_at?: string | null
          pizzeria_name?: string
          posts_count?: number
          topics_count?: number
          updated_at?: string
          user_id?: string | null
          username?: string
          website?: string | null
        }
        Relationships: []
      }
      forum_member_private: {
        Row: {
          banned_at: string | null
          banned_reason: string | null
          created_at: string
          member_id: string
          notify_replies: boolean
          unsubscribe_token: string
          updated_at: string
        }
        Insert: {
          banned_at?: string | null
          banned_reason?: string | null
          created_at?: string
          member_id: string
          notify_replies?: boolean
          unsubscribe_token?: string
          updated_at?: string
        }
        Update: {
          banned_at?: string | null
          banned_reason?: string | null
          created_at?: string
          member_id?: string
          notify_replies?: boolean
          unsubscribe_token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_member_private_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "forum_member"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_moderation: {
        Row: {
          action: string
          created_at: string
          kind: string
          model: string
          reason: string
          ref_id: string
          updated_at: string
          verdict: string
        }
        Insert: {
          action?: string
          created_at?: string
          kind: string
          model: string
          reason?: string
          ref_id: string
          updated_at?: string
          verdict: string
        }
        Update: {
          action?: string
          created_at?: string
          kind?: string
          model?: string
          reason?: string
          ref_id?: string
          updated_at?: string
          verdict?: string
        }
        Relationships: []
      }
      forum_post: {
        Row: {
          author_id: string
          body_html: string
          body_text: string
          created_at: string
          edited_at: string | null
          id: string
          likes_count: number
          moderated_by: string | null
          moderation_note: string | null
          position: number
          reply_to_post_id: string | null
          search: unknown
          status: string
          topic_id: string
          updated_at: string
        }
        Insert: {
          author_id: string
          body_html: string
          body_text?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          likes_count?: number
          moderated_by?: string | null
          moderation_note?: string | null
          position?: number
          reply_to_post_id?: string | null
          search?: unknown
          status?: string
          topic_id: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          body_html?: string
          body_text?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          likes_count?: number
          moderated_by?: string | null
          moderation_note?: string | null
          position?: number
          reply_to_post_id?: string | null
          search?: unknown
          status?: string
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_post_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "forum_member"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_post_moderated_by_fkey"
            columns: ["moderated_by"]
            isOneToOne: false
            referencedRelation: "forum_member"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_post_reply_to_post_id_fkey"
            columns: ["reply_to_post_id"]
            isOneToOne: false
            referencedRelation: "forum_post"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_post_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "forum_topic"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_post_like: {
        Row: {
          created_at: string
          member_id: string
          post_id: string
        }
        Insert: {
          created_at?: string
          member_id: string
          post_id: string
        }
        Update: {
          created_at?: string
          member_id?: string
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_post_like_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "forum_member"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_post_like_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "forum_post"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_report: {
        Row: {
          created_at: string
          id: string
          note: string
          post_id: string
          reason: string
          reporter_id: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
        }
        Insert: {
          created_at?: string
          id?: string
          note?: string
          post_id: string
          reason: string
          reporter_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string
          post_id?: string
          reason?: string
          reporter_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_report_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "forum_post"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_report_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "forum_member"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_report_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "forum_member"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_topic: {
        Row: {
          accepted_post_id: string | null
          author_id: string
          blog_post_id: string | null
          category_id: string
          created_at: string
          first_post_id: string | null
          id: string
          is_locked: boolean
          is_pinned: boolean
          last_post_at: string
          last_post_member_id: string | null
          replies_count: number
          search: unknown
          slug: string
          status: string
          title: string
          updated_at: string
          views_count: number
        }
        Insert: {
          accepted_post_id?: string | null
          author_id: string
          blog_post_id?: string | null
          category_id: string
          created_at?: string
          first_post_id?: string | null
          id?: string
          is_locked?: boolean
          is_pinned?: boolean
          last_post_at?: string
          last_post_member_id?: string | null
          replies_count?: number
          search?: unknown
          slug: string
          status?: string
          title: string
          updated_at?: string
          views_count?: number
        }
        Update: {
          accepted_post_id?: string | null
          author_id?: string
          blog_post_id?: string | null
          category_id?: string
          created_at?: string
          first_post_id?: string | null
          id?: string
          is_locked?: boolean
          is_pinned?: boolean
          last_post_at?: string
          last_post_member_id?: string | null
          replies_count?: number
          search?: unknown
          slug?: string
          status?: string
          title?: string
          updated_at?: string
          views_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "forum_topic_accepted_post_fk"
            columns: ["accepted_post_id"]
            isOneToOne: false
            referencedRelation: "forum_post"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_topic_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "forum_member"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_topic_blog_post_id_fkey"
            columns: ["blog_post_id"]
            isOneToOne: true
            referencedRelation: "blog_post"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_topic_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "forum_category"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_topic_first_post_fk"
            columns: ["first_post_id"]
            isOneToOne: false
            referencedRelation: "forum_post"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_topic_last_post_member_id_fkey"
            columns: ["last_post_member_id"]
            isOneToOne: false
            referencedRelation: "forum_member"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_topic_follow: {
        Row: {
          created_at: string
          member_id: string
          notified_at: string | null
          topic_id: string
        }
        Insert: {
          created_at?: string
          member_id: string
          notified_at?: string | null
          topic_id: string
        }
        Update: {
          created_at?: string
          member_id?: string
          notified_at?: string | null
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_topic_follow_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "forum_member"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_topic_follow_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "forum_topic"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_topic_summary: {
        Row: {
          created_at: string
          model: string
          points: Json
          replies_count: number
          topic_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          model: string
          points: Json
          replies_count: number
          topic_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          model?: string
          points?: Json
          replies_count?: number
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_topic_summary_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "forum_topic"
            referencedColumns: ["id"]
          },
        ]
      }
      google_photo: {
        Row: {
          assigned_item_id: string | null
          created_at: string
          id: string
          image_url: string
          pizzeria_id: string
          position: number
          status: string
          suggested_item_id: string | null
          thumbnail_url: string | null
        }
        Insert: {
          assigned_item_id?: string | null
          created_at?: string
          id?: string
          image_url: string
          pizzeria_id: string
          position: number
          status?: string
          suggested_item_id?: string | null
          thumbnail_url?: string | null
        }
        Update: {
          assigned_item_id?: string | null
          created_at?: string
          id?: string
          image_url?: string
          pizzeria_id?: string
          position?: number
          status?: string
          suggested_item_id?: string | null
          thumbnail_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "google_photo_assigned_item_id_fkey"
            columns: ["assigned_item_id"]
            isOneToOne: false
            referencedRelation: "menu_item"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "google_photo_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "google_photo_suggested_item_id_fkey"
            columns: ["suggested_item_id"]
            isOneToOne: false
            referencedRelation: "menu_item"
            referencedColumns: ["id"]
          },
        ]
      }
      google_photo_fetch: {
        Row: {
          created_at: string
          error: string | null
          id: string
          job_token: string | null
          photos_count: number | null
          pizzeria_id: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          error?: string | null
          id?: string
          job_token?: string | null
          photos_count?: number | null
          pizzeria_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          error?: string | null
          id?: string
          job_token?: string | null
          photos_count?: number | null
          pizzeria_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "google_photo_fetch_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: true
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_import: {
        Row: {
          created_at: string
          error: string | null
          id: string
          items_count: number | null
          job_token: string | null
          pizzeria_id: string
          replace_menu: boolean
          source_filename: string | null
          source_files: Json
          source_mime: string | null
          source_path: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          error?: string | null
          id?: string
          items_count?: number | null
          job_token?: string | null
          pizzeria_id: string
          replace_menu?: boolean
          source_filename?: string | null
          source_files?: Json
          source_mime?: string | null
          source_path?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          error?: string | null
          id?: string
          items_count?: number | null
          job_token?: string | null
          pizzeria_id?: string
          replace_menu?: boolean
          source_filename?: string | null
          source_files?: Json
          source_mime?: string | null
          source_path?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_import_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: true
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item: {
        Row: {
          ai_image_error: string | null
          ai_image_status: string | null
          ai_image_url: string | null
          allergens: Json
          allergens_confirmed_at: string | null
          applies_to: Json | null
          badges: Json
          created_at: string
          dispo: boolean
          id: string
          image_focus_x: number
          image_focus_y: number
          image_url: string | null
          ingredients: string
          name: string
          order_count: number
          pizzeria_id: string
          position: number
          price: number
          rating: number | null
          rating_count: number | null
          sizes: Json
          source_image_path: string | null
          special_from: string | null
          special_until: string | null
          type: string
          updated_at: string
          uploaded_image_url: string | null
          vat_category: string
          view3d_atlas_url: string | null
          view3d_enabled: boolean
          view3d_error: string | null
          view3d_job_token: string | null
          view3d_layers: Json
          view3d_status: string | null
          was: number | null
        }
        Insert: {
          ai_image_error?: string | null
          ai_image_status?: string | null
          ai_image_url?: string | null
          allergens?: Json
          allergens_confirmed_at?: string | null
          applies_to?: Json | null
          badges?: Json
          created_at?: string
          dispo?: boolean
          id?: string
          image_focus_x?: number
          image_focus_y?: number
          image_url?: string | null
          ingredients?: string
          name: string
          order_count?: number
          pizzeria_id: string
          position?: number
          price?: number
          rating?: number | null
          rating_count?: number | null
          sizes?: Json
          source_image_path?: string | null
          special_from?: string | null
          special_until?: string | null
          type?: string
          updated_at?: string
          uploaded_image_url?: string | null
          vat_category?: string
          view3d_atlas_url?: string | null
          view3d_enabled?: boolean
          view3d_error?: string | null
          view3d_job_token?: string | null
          view3d_layers?: Json
          view3d_status?: string | null
          was?: number | null
        }
        Update: {
          ai_image_error?: string | null
          ai_image_status?: string | null
          ai_image_url?: string | null
          allergens?: Json
          allergens_confirmed_at?: string | null
          applies_to?: Json | null
          badges?: Json
          created_at?: string
          dispo?: boolean
          id?: string
          image_focus_x?: number
          image_focus_y?: number
          image_url?: string | null
          ingredients?: string
          name?: string
          order_count?: number
          pizzeria_id?: string
          position?: number
          price?: number
          rating?: number | null
          rating_count?: number | null
          sizes?: Json
          source_image_path?: string | null
          special_from?: string | null
          special_until?: string | null
          type?: string
          updated_at?: string
          uploaded_image_url?: string | null
          vat_category?: string
          view3d_atlas_url?: string | null
          view3d_enabled?: boolean
          view3d_error?: string | null
          view3d_job_token?: string | null
          view3d_layers?: Json
          view3d_status?: string | null
          was?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item_ai_image: {
        Row: {
          auto_apply: boolean
          created_at: string
          error: string | null
          id: string
          job_token: string | null
          menu_item_id: string
          pizzeria_id: string
          seen_at: string | null
          source_image_path: string | null
          status: string
          style: string
          updated_at: string
          url: string | null
        }
        Insert: {
          auto_apply?: boolean
          created_at?: string
          error?: string | null
          id?: string
          job_token?: string | null
          menu_item_id: string
          pizzeria_id: string
          seen_at?: string | null
          source_image_path?: string | null
          status?: string
          style: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          auto_apply?: boolean
          created_at?: string
          error?: string | null
          id?: string
          job_token?: string | null
          menu_item_id?: string
          pizzeria_id?: string
          seen_at?: string | null
          source_image_path?: string | null
          status?: string
          style?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_ai_image_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_item"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_ai_image_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      news_post: {
        Row: {
          body: string
          created_at: string
          id: string
          image_path: string | null
          image_url: string | null
          instagram_media_id: string | null
          instagram_media_type: string | null
          instagram_permalink: string | null
          pizzeria_id: string
          posted_at: string
          published: boolean
          source: string
          title: string
          updated_at: string
        }
        Insert: {
          body?: string
          created_at?: string
          id?: string
          image_path?: string | null
          image_url?: string | null
          instagram_media_id?: string | null
          instagram_media_type?: string | null
          instagram_permalink?: string | null
          pizzeria_id: string
          posted_at?: string
          published?: boolean
          source: string
          title?: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          image_path?: string | null
          image_url?: string | null
          instagram_media_id?: string | null
          instagram_media_type?: string | null
          instagram_permalink?: string | null
          pizzeria_id?: string
          posted_at?: string
          published?: boolean
          source?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "news_post_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      order_event: {
        Row: {
          cash_entry_id: string | null
          created_at: string
          delivered_at: string | null
          id: string
          order_id: string | null
          payload: Json
          pizzeria_id: string
          print_status: string
          sumup_status: string
          type: string
        }
        Insert: {
          cash_entry_id?: string | null
          created_at?: string
          delivered_at?: string | null
          id?: string
          order_id?: string | null
          payload?: Json
          pizzeria_id: string
          print_status?: string
          sumup_status?: string
          type: string
        }
        Update: {
          cash_entry_id?: string | null
          created_at?: string
          delivered_at?: string | null
          id?: string
          order_id?: string | null
          payload?: Json
          pizzeria_id?: string
          print_status?: string
          sumup_status?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_event_cash_entry_id_fkey"
            columns: ["cash_entry_id"]
            isOneToOne: false
            referencedRelation: "cash_entry"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_event_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pizza_order"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_event_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      owner_transfer: {
        Row: {
          claimed_at: string | null
          claimed_by: string | null
          created_at: string
          expires_at: string
          from_owner_id: string
          id: string
          pizzeria_id: string
          status: string
          to_email: string
          token: string
        }
        Insert: {
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          expires_at?: string
          from_owner_id: string
          id?: string
          pizzeria_id: string
          status?: string
          to_email: string
          token: string
        }
        Update: {
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          expires_at?: string
          from_owner_id?: string
          id?: string
          pizzeria_id?: string
          status?: string
          to_email?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "owner_transfer_from_owner_id_fkey"
            columns: ["from_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "owner_transfer_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      phone_call: {
        Row: {
          callback_done_at: string | null
          callback_note: string
          callback_requested: boolean
          called_number: string | null
          caller_number: string | null
          cost_credits: number | null
          cost_eur: number | null
          created_at: string
          customer_name: string
          customer_phone: string
          direction: string
          duration_s: number | null
          ended_at: string | null
          ended_reason: string | null
          events: Json
          id: string
          order_id: string | null
          outcome: string | null
          pizzeria_id: string
          provider: string
          provider_call_id: string
          provider_call_sid: string | null
          reservation_id: string | null
          seen_at: string | null
          started_at: string
          status: string
          summary: string | null
          transcript: Json | null
        }
        Insert: {
          callback_done_at?: string | null
          callback_note?: string
          callback_requested?: boolean
          called_number?: string | null
          caller_number?: string | null
          cost_credits?: number | null
          cost_eur?: number | null
          created_at?: string
          customer_name?: string
          customer_phone?: string
          direction?: string
          duration_s?: number | null
          ended_at?: string | null
          ended_reason?: string | null
          events?: Json
          id?: string
          order_id?: string | null
          outcome?: string | null
          pizzeria_id: string
          provider?: string
          provider_call_id: string
          provider_call_sid?: string | null
          reservation_id?: string | null
          seen_at?: string | null
          started_at?: string
          status?: string
          summary?: string | null
          transcript?: Json | null
        }
        Update: {
          callback_done_at?: string | null
          callback_note?: string
          callback_requested?: boolean
          called_number?: string | null
          caller_number?: string | null
          cost_credits?: number | null
          cost_eur?: number | null
          created_at?: string
          customer_name?: string
          customer_phone?: string
          direction?: string
          duration_s?: number | null
          ended_at?: string | null
          ended_reason?: string | null
          events?: Json
          id?: string
          order_id?: string | null
          outcome?: string | null
          pizzeria_id?: string
          provider?: string
          provider_call_id?: string
          provider_call_sid?: string | null
          reservation_id?: string | null
          seen_at?: string | null
          started_at?: string
          status?: string
          summary?: string | null
          transcript?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "phone_call_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pizza_order"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "phone_call_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "phone_call_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservation"
            referencedColumns: ["id"]
          },
        ]
      }
      pizza_order: {
        Row: {
          address: string | null
          client_name: string
          confirmation_sent_at: string | null
          created_at: string
          email: string | null
          first_name: string | null
          id: string
          items: Json
          last_name: string | null
          marketing_consent: boolean | null
          mode: string
          notes: string | null
          paid_at: string | null
          payment_id: string | null
          payment_provider: string | null
          payment_status: string
          phone: string | null
          pizza_count: number
          pizzeria_id: string
          public_ref: string
          slot_date: string | null
          slot_mins: number | null
          source: string
          status: string
          to_confirm: boolean
          total: number
        }
        Insert: {
          address?: string | null
          client_name?: string
          confirmation_sent_at?: string | null
          created_at?: string
          email?: string | null
          first_name?: string | null
          id?: string
          items?: Json
          last_name?: string | null
          marketing_consent?: boolean | null
          mode?: string
          notes?: string | null
          paid_at?: string | null
          payment_id?: string | null
          payment_provider?: string | null
          payment_status?: string
          phone?: string | null
          pizza_count?: number
          pizzeria_id: string
          public_ref: string
          slot_date?: string | null
          slot_mins?: number | null
          source?: string
          status?: string
          to_confirm?: boolean
          total?: number
        }
        Update: {
          address?: string | null
          client_name?: string
          confirmation_sent_at?: string | null
          created_at?: string
          email?: string | null
          first_name?: string | null
          id?: string
          items?: Json
          last_name?: string | null
          marketing_consent?: boolean | null
          mode?: string
          notes?: string | null
          paid_at?: string | null
          payment_id?: string | null
          payment_provider?: string | null
          payment_status?: string
          phone?: string | null
          pizza_count?: number
          pizzeria_id?: string
          public_ref?: string
          slot_date?: string | null
          slot_mins?: number | null
          source?: string
          status?: string
          to_confirm?: boolean
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "pizza_order_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      pizzeria: {
        Row: {
          accent_color: string | null
          accountant_auto: boolean
          accountant_email: string
          accountant_last_sent: string | null
          address: string
          allergen_notice: string
          ambiance: string | null
          brand_color: string | null
          closures: Json
          created_at: string
          cuisine: string
          custom_domain: string | null
          delivery_fee: number
          delivery_radius: number
          delivery_zones: string
          domain_status: string
          email: string
          font: string | null
          force_closed: boolean
          google_data_id: string | null
          google_maps_url: string | null
          growth_checklist: Json
          has_news: boolean
          hero_from: string | null
          hero_mid: string | null
          hero_to: string | null
          id: string
          instagram_connected: boolean
          instagram_last_sync_at: string | null
          instagram_user_id: string | null
          instagram_username: string | null
          intro: string
          is_demo: boolean
          kitchen_paper_mode: boolean
          legal_name: string
          location_override: Json | null
          logo_light_url: string | null
          logo_url: string | null
          meat_origins: Json
          min_order: number
          modes: Json
          name: string
          onboarding_tour: Json | null
          online_payment: boolean
          order_horizon_days: number
          owner_id: string | null
          pages: Json
          payments: Json
          phone: string
          photos: Json
          plan: string
          pos_print: boolean
          printer_seen_at: string | null
          printer_seen_via: string | null
          published: boolean
          rating: number | null
          rating_count: number
          reservation: Json
          roundness: string | null
          schedule: Json | null
          secondary_color: string | null
          show_logo: boolean
          siret: string
          site_theme: Json
          slots: Json
          slug: string
          stancer_connected: boolean
          stancer_mode: string
          standard_activated_at: string | null
          standard_disabled_at: string | null
          standard_enabled: boolean
          standard_instructions: string
          standard_number: string | null
          standard_order_validation: boolean
          standard_provider_number_id: string | null
          standard_requested_at: string | null
          standard_sms_recap: boolean
          standard_twilio_sid: string | null
          standard_voice: string
          sumup_connected: boolean
          sumup_location_id: string | null
          sumup_store_id: string | null
          tagline: string
          timezone: string
          updated_at: string
          vat_number: string
        }
        Insert: {
          accent_color?: string | null
          accountant_auto?: boolean
          accountant_email?: string
          accountant_last_sent?: string | null
          address?: string
          allergen_notice?: string
          ambiance?: string | null
          brand_color?: string | null
          closures?: Json
          created_at?: string
          cuisine?: string
          custom_domain?: string | null
          delivery_fee?: number
          delivery_radius?: number
          delivery_zones?: string
          domain_status?: string
          email?: string
          font?: string | null
          force_closed?: boolean
          google_data_id?: string | null
          google_maps_url?: string | null
          growth_checklist?: Json
          has_news?: boolean
          hero_from?: string | null
          hero_mid?: string | null
          hero_to?: string | null
          id?: string
          instagram_connected?: boolean
          instagram_last_sync_at?: string | null
          instagram_user_id?: string | null
          instagram_username?: string | null
          intro?: string
          is_demo?: boolean
          kitchen_paper_mode?: boolean
          legal_name?: string
          location_override?: Json | null
          logo_light_url?: string | null
          logo_url?: string | null
          meat_origins?: Json
          min_order?: number
          modes?: Json
          name?: string
          onboarding_tour?: Json | null
          online_payment?: boolean
          order_horizon_days?: number
          owner_id?: string | null
          pages?: Json
          payments?: Json
          phone?: string
          photos?: Json
          plan?: string
          pos_print?: boolean
          printer_seen_at?: string | null
          printer_seen_via?: string | null
          published?: boolean
          rating?: number | null
          rating_count?: number
          reservation?: Json
          roundness?: string | null
          schedule?: Json | null
          secondary_color?: string | null
          show_logo?: boolean
          siret?: string
          site_theme?: Json
          slots?: Json
          slug: string
          stancer_connected?: boolean
          stancer_mode?: string
          standard_activated_at?: string | null
          standard_disabled_at?: string | null
          standard_enabled?: boolean
          standard_instructions?: string
          standard_number?: string | null
          standard_order_validation?: boolean
          standard_provider_number_id?: string | null
          standard_requested_at?: string | null
          standard_sms_recap?: boolean
          standard_twilio_sid?: string | null
          standard_voice?: string
          sumup_connected?: boolean
          sumup_location_id?: string | null
          sumup_store_id?: string | null
          tagline?: string
          timezone?: string
          updated_at?: string
          vat_number?: string
        }
        Update: {
          accent_color?: string | null
          accountant_auto?: boolean
          accountant_email?: string
          accountant_last_sent?: string | null
          address?: string
          allergen_notice?: string
          ambiance?: string | null
          brand_color?: string | null
          closures?: Json
          created_at?: string
          cuisine?: string
          custom_domain?: string | null
          delivery_fee?: number
          delivery_radius?: number
          delivery_zones?: string
          domain_status?: string
          email?: string
          font?: string | null
          force_closed?: boolean
          google_data_id?: string | null
          google_maps_url?: string | null
          growth_checklist?: Json
          has_news?: boolean
          hero_from?: string | null
          hero_mid?: string | null
          hero_to?: string | null
          id?: string
          instagram_connected?: boolean
          instagram_last_sync_at?: string | null
          instagram_user_id?: string | null
          instagram_username?: string | null
          intro?: string
          is_demo?: boolean
          kitchen_paper_mode?: boolean
          legal_name?: string
          location_override?: Json | null
          logo_light_url?: string | null
          logo_url?: string | null
          meat_origins?: Json
          min_order?: number
          modes?: Json
          name?: string
          onboarding_tour?: Json | null
          online_payment?: boolean
          order_horizon_days?: number
          owner_id?: string | null
          pages?: Json
          payments?: Json
          phone?: string
          photos?: Json
          plan?: string
          pos_print?: boolean
          printer_seen_at?: string | null
          printer_seen_via?: string | null
          published?: boolean
          rating?: number | null
          rating_count?: number
          reservation?: Json
          roundness?: string | null
          schedule?: Json | null
          secondary_color?: string | null
          show_logo?: boolean
          siret?: string
          site_theme?: Json
          slots?: Json
          slug?: string
          stancer_connected?: boolean
          stancer_mode?: string
          standard_activated_at?: string | null
          standard_disabled_at?: string | null
          standard_enabled?: boolean
          standard_instructions?: string
          standard_number?: string | null
          standard_order_validation?: boolean
          standard_provider_number_id?: string | null
          standard_requested_at?: string | null
          standard_sms_recap?: boolean
          standard_twilio_sid?: string | null
          standard_voice?: string
          sumup_connected?: boolean
          sumup_location_id?: string | null
          sumup_store_id?: string | null
          tagline?: string
          timezone?: string
          updated_at?: string
          vat_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "pizzeria_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pizzeria_member: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          name: string
          pizzeria_id: string
          sections: string[]
          status: string
          token: string | null
          user_id: string | null
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          name?: string
          pizzeria_id: string
          sections?: string[]
          status?: string
          token?: string | null
          user_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          name?: string
          pizzeria_id?: string
          sections?: string[]
          status?: string
          token?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pizzeria_member_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pizzeria_member_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pizzeria_member_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pizzeria_secrets: {
        Row: {
          instagram_access_token_enc: string | null
          instagram_token_expires_at: string | null
          pizzeria_id: string
          pos_api_key: string | null
          stancer_public_key: string | null
          stancer_secret_key_enc: string | null
          sumup_access_token_enc: string | null
          sumup_refresh_token_enc: string | null
          sumup_token_expires_at: string | null
          updated_at: string
        }
        Insert: {
          instagram_access_token_enc?: string | null
          instagram_token_expires_at?: string | null
          pizzeria_id: string
          pos_api_key?: string | null
          stancer_public_key?: string | null
          stancer_secret_key_enc?: string | null
          sumup_access_token_enc?: string | null
          sumup_refresh_token_enc?: string | null
          sumup_token_expires_at?: string | null
          updated_at?: string
        }
        Update: {
          instagram_access_token_enc?: string | null
          instagram_token_expires_at?: string | null
          pizzeria_id?: string
          pos_api_key?: string | null
          stancer_public_key?: string | null
          stancer_secret_key_enc?: string | null
          sumup_access_token_enc?: string | null
          sumup_refresh_token_enc?: string | null
          sumup_token_expires_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pizzeria_secrets_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: true
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_admin: {
        Row: {
          created_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_admin_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_ai_background: {
        Row: {
          cuisine: string
          focus_x: number
          focus_y: number
          path: string
          style: string
          updated_at: string
        }
        Insert: {
          cuisine?: string
          focus_x?: number
          focus_y?: number
          path: string
          style: string
          updated_at?: string
        }
        Update: {
          cuisine?: string
          focus_x?: number
          focus_y?: number
          path?: string
          style?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_cost: {
        Row: {
          amount_eur: number
          detail: Json | null
          id: string
          kind: string
          occurred_at: string
          pizzeria_id: string | null
          prospect_id: string | null
          provider: string
        }
        Insert: {
          amount_eur: number
          detail?: Json | null
          id?: string
          kind: string
          occurred_at?: string
          pizzeria_id?: string | null
          prospect_id?: string | null
          provider: string
        }
        Update: {
          amount_eur?: number
          detail?: Json | null
          id?: string
          kind?: string
          occurred_at?: string
          pizzeria_id?: string | null
          prospect_id?: string | null
          provider?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_cost_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_cost_prospect_id_fkey"
            columns: ["prospect_id"]
            isOneToOne: false
            referencedRelation: "prospect"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_drink: {
        Row: {
          created_at: string
          id: string
          name: string
          sort_order: number
          source_image_path: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          source_image_path?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          source_image_path?: string | null
        }
        Relationships: []
      }
      platform_drink_image: {
        Row: {
          drink_id: string
          error: string | null
          id: string
          job_token: string | null
          status: string
          style: string
          updated_at: string
          url: string | null
        }
        Insert: {
          drink_id: string
          error?: string | null
          id?: string
          job_token?: string | null
          status?: string
          style: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          drink_id?: string
          error?: string | null
          id?: string
          job_token?: string | null
          status?: string
          style?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "platform_drink_image_drink_id_fkey"
            columns: ["drink_id"]
            isOneToOne: false
            referencedRelation: "platform_drink"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_meta: {
        Row: {
          connected_at: string
          dm_synced_at: string | null
          id: number
          ig_user_id: string | null
          last_refresh_at: string | null
          page_id: string | null
          page_name: string
          page_token_enc: string | null
          user_token_enc: string | null
          user_token_expires_at: string | null
          username: string
        }
        Insert: {
          connected_at?: string
          dm_synced_at?: string | null
          id?: number
          ig_user_id?: string | null
          last_refresh_at?: string | null
          page_id?: string | null
          page_name?: string
          page_token_enc?: string | null
          user_token_enc?: string | null
          user_token_expires_at?: string | null
          username?: string
        }
        Update: {
          connected_at?: string
          dm_synced_at?: string | null
          id?: number
          ig_user_id?: string | null
          last_refresh_at?: string | null
          page_id?: string | null
          page_name?: string
          page_token_enc?: string | null
          user_token_enc?: string | null
          user_token_expires_at?: string | null
          username?: string
        }
        Relationships: []
      }
      platform_note: {
        Row: {
          body: string
          key: string
          updated_at: string
        }
        Insert: {
          body?: string
          key: string
          updated_at?: string
        }
        Update: {
          body?: string
          key?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_photo_preset: {
        Row: {
          created_at: string
          cuisine: string
          id: string
          slot: string
          sort_order: number
          url: string
        }
        Insert: {
          created_at?: string
          cuisine?: string
          id?: string
          slot: string
          sort_order?: number
          url: string
        }
        Update: {
          created_at?: string
          cuisine?: string
          id?: string
          slot?: string
          sort_order?: number
          url?: string
        }
        Relationships: []
      }
      platform_supplement: {
        Row: {
          created_at: string
          cuisine: string
          focus_x: number
          focus_y: number
          id: string
          image_url: string
          name: string
          sort_order: number
          source_image_path: string | null
        }
        Insert: {
          created_at?: string
          cuisine?: string
          focus_x?: number
          focus_y?: number
          id?: string
          image_url: string
          name: string
          sort_order?: number
          source_image_path?: string | null
        }
        Update: {
          created_at?: string
          cuisine?: string
          focus_x?: number
          focus_y?: number
          id?: string
          image_url?: string
          name?: string
          sort_order?: number
          source_image_path?: string | null
        }
        Relationships: []
      }
      platform_supplement_image: {
        Row: {
          error: string | null
          id: string
          job_token: string | null
          status: string
          style: string
          supplement_id: string
          updated_at: string
          url: string | null
        }
        Insert: {
          error?: string | null
          id?: string
          job_token?: string | null
          status?: string
          style: string
          supplement_id: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          error?: string | null
          id?: string
          job_token?: string | null
          status?: string
          style?: string
          supplement_id?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "platform_supplement_image_supplement_id_fkey"
            columns: ["supplement_id"]
            isOneToOne: false
            referencedRelation: "platform_supplement"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          custom_email_verified: boolean
          email: string
          email_verification_token: string | null
          email_verification_token_expires_at: string | null
          id: string
          registration_complete: boolean
          registration_step: number
          role_type: Database["public"]["Enums"]["user_role"]
          updated_at: string
          username: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          custom_email_verified?: boolean
          email: string
          email_verification_token?: string | null
          email_verification_token_expires_at?: string | null
          id: string
          registration_complete?: boolean
          registration_step?: number
          role_type?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
          username: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          custom_email_verified?: boolean
          email?: string
          email_verification_token?: string | null
          email_verification_token_expires_at?: string | null
          id?: string
          registration_complete?: boolean
          registration_step?: number
          role_type?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
          username?: string
        }
        Relationships: []
      }
      prospect: {
        Row: {
          address: string | null
          city: string | null
          created_at: string
          cuisine: string
          email: string | null
          id: string
          is_food_truck: boolean
          last_contact_at: string | null
          letter_basket_uplift: number | null
          letter_nights_per_month: number | null
          letter_online_ratio: number | null
          letter_orders_per_night: number | null
          name: string
          next_followup_at: string | null
          notes: string | null
          phone: string | null
          pizzeria_id: string | null
          position: number
          postal_code: string | null
          schedule: Json | null
          stage: string
          testimonial_author: string | null
          testimonial_enabled: boolean
          testimonial_logo_url: string | null
          testimonial_metric: string | null
          testimonial_metric_label: string | null
          testimonial_quote: string | null
          testimonial_url: string | null
          unsubscribe_token: string
          unsubscribed_at: string | null
          updated_at: string
          website: string | null
        }
        Insert: {
          address?: string | null
          city?: string | null
          created_at?: string
          cuisine?: string
          email?: string | null
          id?: string
          is_food_truck?: boolean
          last_contact_at?: string | null
          letter_basket_uplift?: number | null
          letter_nights_per_month?: number | null
          letter_online_ratio?: number | null
          letter_orders_per_night?: number | null
          name: string
          next_followup_at?: string | null
          notes?: string | null
          phone?: string | null
          pizzeria_id?: string | null
          position?: number
          postal_code?: string | null
          schedule?: Json | null
          stage?: string
          testimonial_author?: string | null
          testimonial_enabled?: boolean
          testimonial_logo_url?: string | null
          testimonial_metric?: string | null
          testimonial_metric_label?: string | null
          testimonial_quote?: string | null
          testimonial_url?: string | null
          unsubscribe_token?: string
          unsubscribed_at?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          address?: string | null
          city?: string | null
          created_at?: string
          cuisine?: string
          email?: string | null
          id?: string
          is_food_truck?: boolean
          last_contact_at?: string | null
          letter_basket_uplift?: number | null
          letter_nights_per_month?: number | null
          letter_online_ratio?: number | null
          letter_orders_per_night?: number | null
          name?: string
          next_followup_at?: string | null
          notes?: string | null
          phone?: string | null
          pizzeria_id?: string | null
          position?: number
          postal_code?: string | null
          schedule?: Json | null
          stage?: string
          testimonial_author?: string | null
          testimonial_enabled?: boolean
          testimonial_logo_url?: string | null
          testimonial_metric?: string | null
          testimonial_metric_label?: string | null
          testimonial_quote?: string | null
          testimonial_url?: string | null
          unsubscribe_token?: string
          unsubscribed_at?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prospect_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      prospect_contact: {
        Row: {
          contacted_at: string
          created_at: string
          done_at: string | null
          id: string
          kind: string
          method: string | null
          next_followup_at: string | null
          note: string | null
          parent_id: string | null
          prospect_id: string
          tag: string | null
        }
        Insert: {
          contacted_at?: string
          created_at?: string
          done_at?: string | null
          id?: string
          kind?: string
          method?: string | null
          next_followup_at?: string | null
          note?: string | null
          parent_id?: string | null
          prospect_id: string
          tag?: string | null
        }
        Update: {
          contacted_at?: string
          created_at?: string
          done_at?: string | null
          id?: string
          kind?: string
          method?: string | null
          next_followup_at?: string | null
          note?: string | null
          parent_id?: string | null
          prospect_id?: string
          tag?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prospect_contact_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "prospect_contact"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospect_contact_prospect_id_fkey"
            columns: ["prospect_id"]
            isOneToOne: false
            referencedRelation: "prospect"
            referencedColumns: ["id"]
          },
        ]
      }
      prospect_dismiss_reason: {
        Row: {
          created_at: string
          id: string
          label: string
          position: number
        }
        Insert: {
          created_at?: string
          id?: string
          label: string
          position?: number
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          position?: number
        }
        Relationships: []
      }
      prospect_dm: {
        Row: {
          at: string | null
          body: string
          citation: string | null
          contact_id: string | null
          created_at: string
          id: string
          ig_message_id: string | null
          kind: string
          lead_id: string
          status: string
          variant: string | null
        }
        Insert: {
          at?: string | null
          body: string
          citation?: string | null
          contact_id?: string | null
          created_at?: string
          id?: string
          ig_message_id?: string | null
          kind: string
          lead_id: string
          status?: string
          variant?: string | null
        }
        Update: {
          at?: string | null
          body?: string
          citation?: string | null
          contact_id?: string | null
          created_at?: string
          id?: string
          ig_message_id?: string | null
          kind?: string
          lead_id?: string
          status?: string
          variant?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prospect_dm_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "prospect_contact"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospect_dm_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "prospect_lead"
            referencedColumns: ["id"]
          },
        ]
      }
      prospect_email: {
        Row: {
          contact_id: string | null
          created_at: string
          direction: string
          from_email: string
          html: string | null
          id: string
          outbox_id: string | null
          prospect_id: string | null
          resend_email_id: string | null
          subject: string
          text_body: string | null
          to_email: string
        }
        Insert: {
          contact_id?: string | null
          created_at?: string
          direction: string
          from_email: string
          html?: string | null
          id?: string
          outbox_id?: string | null
          prospect_id?: string | null
          resend_email_id?: string | null
          subject?: string
          text_body?: string | null
          to_email: string
        }
        Update: {
          contact_id?: string | null
          created_at?: string
          direction?: string
          from_email?: string
          html?: string | null
          id?: string
          outbox_id?: string | null
          prospect_id?: string | null
          resend_email_id?: string | null
          subject?: string
          text_body?: string | null
          to_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "prospect_email_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "prospect_contact"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospect_email_outbox_id_fkey"
            columns: ["outbox_id"]
            isOneToOne: false
            referencedRelation: "email_outbox"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospect_email_prospect_id_fkey"
            columns: ["prospect_id"]
            isOneToOne: false
            referencedRelation: "prospect"
            referencedColumns: ["id"]
          },
        ]
      }
      prospect_email_attachment: {
        Row: {
          created_at: string
          email_id: string
          file_name: string
          file_size: number
          id: string
          mime_type: string
          storage_path: string
        }
        Insert: {
          created_at?: string
          email_id: string
          file_name: string
          file_size: number
          id?: string
          mime_type: string
          storage_path: string
        }
        Update: {
          created_at?: string
          email_id?: string
          file_name?: string
          file_size?: number
          id?: string
          mime_type?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "prospect_email_attachment_email_id_fkey"
            columns: ["email_id"]
            isOneToOne: false
            referencedRelation: "prospect_email"
            referencedColumns: ["id"]
          },
        ]
      }
      prospect_invite: {
        Row: {
          claimed_at: string | null
          claimed_by: string | null
          created_at: string
          email_submitted_at: string | null
          expires_at: string
          id: string
          pizzeria_id: string
          prospect_email: string | null
          status: string
          token: string
          trial_months: number
        }
        Insert: {
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          email_submitted_at?: string | null
          expires_at?: string
          id?: string
          pizzeria_id: string
          prospect_email?: string | null
          status?: string
          token: string
          trial_months?: number
        }
        Update: {
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          email_submitted_at?: string | null
          expires_at?: string
          id?: string
          pizzeria_id?: string
          prospect_email?: string | null
          status?: string
          token?: string
          trial_months?: number
        }
        Relationships: [
          {
            foreignKeyName: "prospect_invite_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      prospect_lead: {
        Row: {
          address: string | null
          city: string | null
          confidence: string | null
          department: string | null
          dismissed_at: string | null
          dismissed_reason: string | null
          dismissed_reasons: string[]
          dm_commented_at: string | null
          dm_cycle: number
          dm_igsid: string | null
          dm_note: string | null
          dm_paused_until: string | null
          dm_relance1_at: string | null
          dm_relance2_at: string | null
          dm_replied_at: string | null
          dm_sent_at: string | null
          dm_stopped_at: string | null
          dm_variant: string | null
          enriched_at: string | null
          facebook_url: string | null
          fb_followed_at: string | null
          fb_liked_at: string | null
          fb_searched_at: string | null
          first_seen_at: string
          id: string
          ig_followed_at: string | null
          ig_liked_at: string | null
          ig_searched_at: string | null
          import_key: string
          instagram_url: string | null
          link_detail: string | null
          link_suggestions: Json | null
          manager_name: string | null
          name: string
          notes: string | null
          opened_on: string | null
          phone: string | null
          postal_code: string | null
          promoted_at: string | null
          prospect_id: string | null
          rejected_links: string[]
          score: number | null
          search_text: string | null
          segment: string | null
          siret: string | null
          social_at: string | null
          social_note: string | null
          source: string
          updated_at: string
          website: string | null
        }
        Insert: {
          address?: string | null
          city?: string | null
          confidence?: string | null
          department?: string | null
          dismissed_at?: string | null
          dismissed_reason?: string | null
          dismissed_reasons?: string[]
          dm_commented_at?: string | null
          dm_cycle?: number
          dm_igsid?: string | null
          dm_note?: string | null
          dm_paused_until?: string | null
          dm_relance1_at?: string | null
          dm_relance2_at?: string | null
          dm_replied_at?: string | null
          dm_sent_at?: string | null
          dm_stopped_at?: string | null
          dm_variant?: string | null
          enriched_at?: string | null
          facebook_url?: string | null
          fb_followed_at?: string | null
          fb_liked_at?: string | null
          fb_searched_at?: string | null
          first_seen_at?: string
          id?: string
          ig_followed_at?: string | null
          ig_liked_at?: string | null
          ig_searched_at?: string | null
          import_key: string
          instagram_url?: string | null
          link_detail?: string | null
          link_suggestions?: Json | null
          manager_name?: string | null
          name: string
          notes?: string | null
          opened_on?: string | null
          phone?: string | null
          postal_code?: string | null
          promoted_at?: string | null
          prospect_id?: string | null
          rejected_links?: string[]
          score?: number | null
          search_text?: string | null
          segment?: string | null
          siret?: string | null
          social_at?: string | null
          social_note?: string | null
          source: string
          updated_at?: string
          website?: string | null
        }
        Update: {
          address?: string | null
          city?: string | null
          confidence?: string | null
          department?: string | null
          dismissed_at?: string | null
          dismissed_reason?: string | null
          dismissed_reasons?: string[]
          dm_commented_at?: string | null
          dm_cycle?: number
          dm_igsid?: string | null
          dm_note?: string | null
          dm_paused_until?: string | null
          dm_relance1_at?: string | null
          dm_relance2_at?: string | null
          dm_replied_at?: string | null
          dm_sent_at?: string | null
          dm_stopped_at?: string | null
          dm_variant?: string | null
          enriched_at?: string | null
          facebook_url?: string | null
          fb_followed_at?: string | null
          fb_liked_at?: string | null
          fb_searched_at?: string | null
          first_seen_at?: string
          id?: string
          ig_followed_at?: string | null
          ig_liked_at?: string | null
          ig_searched_at?: string | null
          import_key?: string
          instagram_url?: string | null
          link_detail?: string | null
          link_suggestions?: Json | null
          manager_name?: string | null
          name?: string
          notes?: string | null
          opened_on?: string | null
          phone?: string | null
          postal_code?: string | null
          promoted_at?: string | null
          prospect_id?: string | null
          rejected_links?: string[]
          score?: number | null
          search_text?: string | null
          segment?: string | null
          siret?: string | null
          social_at?: string | null
          social_note?: string | null
          source?: string
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prospect_lead_prospect_id_fkey"
            columns: ["prospect_id"]
            isOneToOne: false
            referencedRelation: "prospect"
            referencedColumns: ["id"]
          },
        ]
      }
      prospect_letter: {
        Row: {
          generated_at: string
          generated_by_email: string
          id: string
          prospect_id: string
          send_error: string | null
          send_price_ht: number | null
          send_price_ttc: number | null
          send_provider: string | null
          send_ref: string | null
          send_status: string | null
          sent_at: string | null
          sent_by_email: string | null
          size_bytes: number
          storage_path: string
        }
        Insert: {
          generated_at?: string
          generated_by_email: string
          id: string
          prospect_id: string
          send_error?: string | null
          send_price_ht?: number | null
          send_price_ttc?: number | null
          send_provider?: string | null
          send_ref?: string | null
          send_status?: string | null
          sent_at?: string | null
          sent_by_email?: string | null
          size_bytes: number
          storage_path: string
        }
        Update: {
          generated_at?: string
          generated_by_email?: string
          id?: string
          prospect_id?: string
          send_error?: string | null
          send_price_ht?: number | null
          send_price_ttc?: number | null
          send_provider?: string | null
          send_ref?: string | null
          send_status?: string | null
          sent_at?: string | null
          sent_by_email?: string | null
          size_bytes?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "prospect_letter_prospect_id_fkey"
            columns: ["prospect_id"]
            isOneToOne: false
            referencedRelation: "prospect"
            referencedColumns: ["id"]
          },
        ]
      }
      prospect_script: {
        Row: {
          body: string
          created_at: string
          id: string
          objective: string
          position: number
          title: string
          updated_at: string
        }
        Insert: {
          body?: string
          created_at?: string
          id?: string
          objective?: string
          position?: number
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          objective?: string
          position?: number
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      reservation: {
        Row: {
          confirmation_sent_at: string | null
          created_at: string
          date: string
          email: string | null
          id: string
          mins: number
          name: string
          notes: string | null
          party: number
          phone: string
          pinned: boolean
          pizzeria_id: string
          public_ref: string
          reminder_sent_at: string | null
          source: string
          status: string
          zone_id: string | null
        }
        Insert: {
          confirmation_sent_at?: string | null
          created_at?: string
          date: string
          email?: string | null
          id?: string
          mins?: number
          name: string
          notes?: string | null
          party?: number
          phone?: string
          pinned?: boolean
          pizzeria_id: string
          public_ref: string
          reminder_sent_at?: string | null
          source?: string
          status?: string
          zone_id?: string | null
        }
        Update: {
          confirmation_sent_at?: string | null
          created_at?: string
          date?: string
          email?: string | null
          id?: string
          mins?: number
          name?: string
          notes?: string | null
          party?: number
          phone?: string
          pinned?: boolean
          pizzeria_id?: string
          public_ref?: string
          reminder_sent_at?: string | null
          source?: string
          status?: string
          zone_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reservation_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "room_zone"
            referencedColumns: ["id"]
          },
        ]
      }
      reservation_table: {
        Row: {
          date: string
          dur: number
          mins: number
          pizzeria_id: string
          reservation_id: string
          table_id: string
        }
        Insert: {
          date: string
          dur: number
          mins: number
          pizzeria_id: string
          reservation_id: string
          table_id: string
        }
        Update: {
          date?: string
          dur?: number
          mins?: number
          pizzeria_id?: string
          reservation_id?: string
          table_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_table_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_table_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_table_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "room_table"
            referencedColumns: ["id"]
          },
        ]
      }
      review: {
        Row: {
          comment: string | null
          comment_status: string
          created_at: string
          email: string
          id: string
          order_id: string | null
          pizzeria_id: string
          rating: number | null
          reservation_id: string | null
          sent_at: string | null
          submitted_at: string | null
          token: string
        }
        Insert: {
          comment?: string | null
          comment_status?: string
          created_at?: string
          email: string
          id?: string
          order_id?: string | null
          pizzeria_id: string
          rating?: number | null
          reservation_id?: string | null
          sent_at?: string | null
          submitted_at?: string | null
          token: string
        }
        Update: {
          comment?: string | null
          comment_status?: string
          created_at?: string
          email?: string
          id?: string
          order_id?: string | null
          pizzeria_id?: string
          rating?: number | null
          reservation_id?: string | null
          sent_at?: string | null
          submitted_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "pizza_order"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "reservation"
            referencedColumns: ["id"]
          },
        ]
      }
      review_item: {
        Row: {
          id: string
          menu_item_id: string
          rating: number | null
          review_id: string
        }
        Insert: {
          id?: string
          menu_item_id: string
          rating?: number | null
          review_id: string
        }
        Update: {
          id?: string
          menu_item_id?: string
          rating?: number | null
          review_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_item_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_item"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_item_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "review"
            referencedColumns: ["id"]
          },
        ]
      }
      room_combo: {
        Row: {
          created_at: string
          id: string
          name: string
          pizzeria_id: string
          position: number
          zone_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name?: string
          pizzeria_id: string
          position?: number
          zone_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          pizzeria_id?: string
          position?: number
          zone_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_combo_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_combo_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "room_zone"
            referencedColumns: ["id"]
          },
        ]
      }
      room_fixture: {
        Row: {
          created_at: string
          h: number
          id: string
          pizzeria_id: string
          rot: number
          type: string
          w: number
          x: number
          y: number
          zone_id: string
        }
        Insert: {
          created_at?: string
          h?: number
          id?: string
          pizzeria_id: string
          rot?: number
          type: string
          w?: number
          x?: number
          y?: number
          zone_id: string
        }
        Update: {
          created_at?: string
          h?: number
          id?: string
          pizzeria_id?: string
          rot?: number
          type?: string
          w?: number
          x?: number
          y?: number
          zone_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_fixture_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_fixture_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "room_zone"
            referencedColumns: ["id"]
          },
        ]
      }
      room_group: {
        Row: {
          created_at: string
          id: string
          pizzeria_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          pizzeria_id: string
        }
        Update: {
          created_at?: string
          id?: string
          pizzeria_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_group_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      room_table: {
        Row: {
          bookable: boolean
          combo_id: string | null
          combo_pos: number
          created_at: string
          dirty: boolean
          group_id: string | null
          h: number
          id: string
          name: string
          pizzeria_id: string
          rot: number
          seats: number
          shape: string
          w: number
          x: number
          y: number
          zone_id: string
        }
        Insert: {
          bookable?: boolean
          combo_id?: string | null
          combo_pos?: number
          created_at?: string
          dirty?: boolean
          group_id?: string | null
          h?: number
          id?: string
          name: string
          pizzeria_id: string
          rot?: number
          seats?: number
          shape?: string
          w?: number
          x?: number
          y?: number
          zone_id: string
        }
        Update: {
          bookable?: boolean
          combo_id?: string | null
          combo_pos?: number
          created_at?: string
          dirty?: boolean
          group_id?: string | null
          h?: number
          id?: string
          name?: string
          pizzeria_id?: string
          rot?: number
          seats?: number
          shape?: string
          w?: number
          x?: number
          y?: number
          zone_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_table_combo_id_fkey"
            columns: ["combo_id"]
            isOneToOne: false
            referencedRelation: "room_combo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_table_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "room_group"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_table_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_table_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "room_zone"
            referencedColumns: ["id"]
          },
        ]
      }
      room_ticket: {
        Row: {
          closed_at: string | null
          discount_cents: number
          discount_reason: string
          group_id: string | null
          id: string
          opened_at: string
          opened_by: string
          order_id: string | null
          pizzeria_id: string
          public_ref: string
          seats: number
          send_count: number
          status: string
          table_id: string | null
          tip_cents: number
        }
        Insert: {
          closed_at?: string | null
          discount_cents?: number
          discount_reason?: string
          group_id?: string | null
          id?: string
          opened_at?: string
          opened_by?: string
          order_id?: string | null
          pizzeria_id: string
          public_ref: string
          seats?: number
          send_count?: number
          status?: string
          table_id?: string | null
          tip_cents?: number
        }
        Update: {
          closed_at?: string | null
          discount_cents?: number
          discount_reason?: string
          group_id?: string | null
          id?: string
          opened_at?: string
          opened_by?: string
          order_id?: string | null
          pizzeria_id?: string
          public_ref?: string
          seats?: number
          send_count?: number
          status?: string
          table_id?: string | null
          tip_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "room_ticket_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "room_group"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_ticket_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pizza_order"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_ticket_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_ticket_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "room_table"
            referencedColumns: ["id"]
          },
        ]
      }
      room_ticket_line: {
        Row: {
          cancel_reason: string
          created_at: string
          created_by: string
          id: string
          label: string
          menu_item_id: string | null
          note: string
          paid_qty: number
          qty: number
          seat: number | null
          send_no: number | null
          sent_at: string | null
          size: string | null
          status: string
          supplements: Json
          ticket_id: string
          unit_cents: number
          vat_category: string
        }
        Insert: {
          cancel_reason?: string
          created_at?: string
          created_by?: string
          id?: string
          label: string
          menu_item_id?: string | null
          note?: string
          paid_qty?: number
          qty?: number
          seat?: number | null
          send_no?: number | null
          sent_at?: string | null
          size?: string | null
          status?: string
          supplements?: Json
          ticket_id: string
          unit_cents: number
          vat_category?: string
        }
        Update: {
          cancel_reason?: string
          created_at?: string
          created_by?: string
          id?: string
          label?: string
          menu_item_id?: string | null
          note?: string
          paid_qty?: number
          qty?: number
          seat?: number | null
          send_no?: number | null
          sent_at?: string | null
          size?: string | null
          status?: string
          supplements?: Json
          ticket_id?: string
          unit_cents?: number
          vat_category?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_ticket_line_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_item"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_ticket_line_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "room_ticket"
            referencedColumns: ["id"]
          },
        ]
      }
      room_ticket_payment: {
        Row: {
          amount_cents: number
          cash_given_cents: number
          created_at: string
          created_by: string
          id: string
          method: string
          part_label: string
          ticket_id: string
        }
        Insert: {
          amount_cents: number
          cash_given_cents?: number
          created_at?: string
          created_by?: string
          id?: string
          method: string
          part_label?: string
          ticket_id: string
        }
        Update: {
          amount_cents?: number
          cash_given_cents?: number
          created_at?: string
          created_by?: string
          id?: string
          method?: string
          part_label?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_ticket_payment_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "room_ticket"
            referencedColumns: ["id"]
          },
        ]
      }
      room_zone: {
        Row: {
          bookable: boolean
          created_at: string
          height_dm: number
          id: string
          name: string
          pizzeria_id: string
          position: number
          width_dm: number
        }
        Insert: {
          bookable?: boolean
          created_at?: string
          height_dm?: number
          id?: string
          name?: string
          pizzeria_id: string
          position?: number
          width_dm?: number
        }
        Update: {
          bookable?: boolean
          created_at?: string
          height_dm?: number
          id?: string
          name?: string
          pizzeria_id?: string
          position?: number
          width_dm?: number
        }
        Relationships: [
          {
            foreignKeyName: "room_zone_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      site_request: {
        Row: {
          brief: string
          created_at: string
          delivered_at: string | null
          id: string
          paid_at: string | null
          phone: string
          pizzeria_id: string
          price_ht: number
          quoted_at: string | null
          refs: string
          status: string
          updated_at: string
        }
        Insert: {
          brief?: string
          created_at?: string
          delivered_at?: string | null
          id?: string
          paid_at?: string | null
          phone?: string
          pizzeria_id: string
          price_ht?: number
          quoted_at?: string | null
          refs?: string
          status?: string
          updated_at?: string
        }
        Update: {
          brief?: string
          created_at?: string
          delivered_at?: string | null
          id?: string
          paid_at?: string | null
          phone?: string
          pizzeria_id?: string
          price_ht?: number
          quoted_at?: string | null
          refs?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_request_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      stancer_onboarding: {
        Row: {
          account_id: string | null
          company_id: string
          created_at: string
          last_checked_at: string | null
          pizzeria_id: string
          status: string
          subscription_link: string | null
          updated_at: string
        }
        Insert: {
          account_id?: string | null
          company_id: string
          created_at?: string
          last_checked_at?: string | null
          pizzeria_id: string
          status?: string
          subscription_link?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          company_id?: string
          created_at?: string
          last_checked_at?: string | null
          pizzeria_id?: string
          status?: string
          subscription_link?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stancer_onboarding_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: true
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription: {
        Row: {
          cancel_requested_at: string | null
          canceled_at: string | null
          card_added_at: string | null
          card_brand: string | null
          card_exp_month: number | null
          card_exp_year: number | null
          card_last4: string | null
          charge_attempts: number
          created_at: string
          current_period_end: string | null
          id: string
          last_charge_error: string | null
          monthly_price: number
          next_charge_at: string | null
          notes: string | null
          pending_intent_at: string | null
          pending_intent_id: string | null
          pending_intent_kind: string | null
          pizzeria_id: string
          stancer_card_id: string | null
          stancer_customer_id: string | null
          started_at: string | null
          status: string
          trial_end: string | null
          trial_reminder_sent_at: string | null
          trial_start: string | null
          updated_at: string
        }
        Insert: {
          cancel_requested_at?: string | null
          canceled_at?: string | null
          card_added_at?: string | null
          card_brand?: string | null
          card_exp_month?: number | null
          card_exp_year?: number | null
          card_last4?: string | null
          charge_attempts?: number
          created_at?: string
          current_period_end?: string | null
          id?: string
          last_charge_error?: string | null
          monthly_price?: number
          next_charge_at?: string | null
          notes?: string | null
          pending_intent_at?: string | null
          pending_intent_id?: string | null
          pending_intent_kind?: string | null
          pizzeria_id: string
          stancer_card_id?: string | null
          stancer_customer_id?: string | null
          started_at?: string | null
          status?: string
          trial_end?: string | null
          trial_reminder_sent_at?: string | null
          trial_start?: string | null
          updated_at?: string
        }
        Update: {
          cancel_requested_at?: string | null
          canceled_at?: string | null
          card_added_at?: string | null
          card_brand?: string | null
          card_exp_month?: number | null
          card_exp_year?: number | null
          card_last4?: string | null
          charge_attempts?: number
          created_at?: string
          current_period_end?: string | null
          id?: string
          last_charge_error?: string | null
          monthly_price?: number
          next_charge_at?: string | null
          notes?: string | null
          pending_intent_at?: string | null
          pending_intent_id?: string | null
          pending_intent_kind?: string | null
          pizzeria_id?: string
          stancer_card_id?: string | null
          stancer_customer_id?: string | null
          started_at?: string | null
          status?: string
          trial_end?: string | null
          trial_reminder_sent_at?: string | null
          trial_start?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: true
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_payment: {
        Row: {
          amount_ht_cents: number
          card_brand: string | null
          card_last4: string | null
          created_at: string
          error: string | null
          id: string
          invoice_no: string | null
          paid_at: string | null
          period_end: string
          period_start: string
          pizzeria_id: string
          stancer_intent_id: string | null
          stancer_payment_id: string | null
          status: string
          total_cents: number
          vat_cents: number
          vat_rate: number
        }
        Insert: {
          amount_ht_cents: number
          card_brand?: string | null
          card_last4?: string | null
          created_at?: string
          error?: string | null
          id?: string
          invoice_no?: string | null
          paid_at?: string | null
          period_end: string
          period_start: string
          pizzeria_id: string
          stancer_intent_id?: string | null
          stancer_payment_id?: string | null
          status?: string
          total_cents: number
          vat_cents?: number
          vat_rate?: number
        }
        Update: {
          amount_ht_cents?: number
          card_brand?: string | null
          card_last4?: string | null
          created_at?: string
          error?: string | null
          id?: string
          invoice_no?: string | null
          paid_at?: string | null
          period_end?: string
          period_start?: string
          pizzeria_id?: string
          stancer_intent_id?: string | null
          stancer_payment_id?: string | null
          status?: string
          total_cents?: number
          vat_cents?: number
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "subscription_payment_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      team_member: {
        Row: {
          bio: string
          created_at: string
          id: string
          name: string
          photo_url: string | null
          pizzeria_id: string
          position: number
          role: string
        }
        Insert: {
          bio?: string
          created_at?: string
          id?: string
          name: string
          photo_url?: string | null
          pizzeria_id: string
          position?: number
          role?: string
        }
        Update: {
          bio?: string
          created_at?: string
          id?: string
          name?: string
          photo_url?: string | null
          pizzeria_id?: string
          position?: number
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_member_pizzeria_id_fkey"
            columns: ["pizzeria_id"]
            isOneToOne: false
            referencedRelation: "pizzeria"
            referencedColumns: ["id"]
          },
        ]
      }
      vat_rate: {
        Row: {
          category: string
          created_at: string
          id: string
          label: string
          mode: string | null
          rate_bp: number
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          category: string
          created_at?: string
          id?: string
          label?: string
          mode?: string | null
          rate_bp: number
          valid_from?: string
          valid_to?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          label?: string
          mode?: string | null
          rate_bp?: number
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apply_seating: {
        Args: { p_assign: Json; p_dur: number; p_pizzeria: string }
        Returns: undefined
      }
      bump_menu_item_order_counts: {
        Args: { p_ids: string[] }
        Returns: undefined
      }
      cash_append_closure: {
        Args: {
          p_canon: string
          p_entry_seq_from?: number
          p_entry_seq_to?: number
          p_kind: string
          p_label: string
          p_payment_lines?: Json
          p_period_end: string
          p_period_start: string
          p_pizzeria: string
          p_software_version: string
          p_ticket_count?: number
          p_total_cents?: number
          p_vat_lines?: Json
        }
        Returns: {
          created_at: string
          entry_seq_from: number | null
          entry_seq_to: number | null
          grand_total_cents: number
          hash: string
          hash_prev: string | null
          id: string
          kind: string
          label: string
          payload_canon: string
          payment_lines: Json
          period_end: string
          period_start: string
          pizzeria_id: string
          seq: number
          ticket_count: number
          total_cents: number
          vat_lines: Json
        }
        SetofOptions: {
          from: "*"
          to: "cash_closure"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cash_append_entry: {
        Args: {
          p_cancels?: string
          p_canon: string
          p_items?: Json
          p_mode?: string
          p_operator?: string
          p_order?: string
          p_payments?: Json
          p_pizzeria: string
          p_software_version: string
          p_ticket?: boolean
          p_total_cents: number
          p_type: string
          p_vat_lines?: Json
        }
        Returns: {
          cancels_entry_id: string | null
          created_at: string
          grand_total_cents: number
          hash: string
          hash_prev: string | null
          id: string
          items: Json
          mode: string | null
          operator: string
          order_id: string | null
          payload_canon: string
          payments: Json
          pizzeria_id: string
          seq: number
          software_version: string
          ticket_number: number | null
          total_cents: number
          type: string
          vat_lines: Json
        }
        SetofOptions: {
          from: "*"
          to: "cash_entry"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cash_append_event: {
        Args: {
          p_canon: string
          p_detail?: Json
          p_operator?: string
          p_pizzeria: string
          p_software_version: string
          p_type: string
        }
        Returns: {
          created_at: string
          detail: Json
          hash: string
          hash_prev: string | null
          id: string
          operator: string
          payload_canon: string
          pizzeria_id: string
          seq: number
          software_version: string
          type: string
        }
        SetofOptions: {
          from: "*"
          to: "cash_event"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      claim_email_outbox: {
        Args: { batch: number }
        Returns: {
          attachments: Json
          attempts: number
          claimed_at: string | null
          created_at: string
          delivery_at: string | null
          delivery_detail: string | null
          delivery_status: string | null
          from_email: string | null
          html: string
          id: string
          last_error: string | null
          next_attempt_at: string
          reply_to: string | null
          resend_id: string | null
          sent_at: string | null
          status: string
          subject: string
          text_body: string
          to_email: string
        }[]
        SetofOptions: {
          from: "*"
          to: "email_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      forum_can_post: { Args: never; Returns: boolean }
      forum_is_end_user: { Args: never; Returns: boolean }
      forum_is_moderator: { Args: never; Returns: boolean }
      forum_match_documents: {
        Args: {
          exclude_ref?: string
          kinds: string[]
          match_count: number
          query_embedding: string
        }
        Returns: {
          kind: string
          ref_id: string
          similarity: number
        }[]
      }
      forum_member_id: { Args: never; Returns: string }
      forum_rate_limit_ok: {
        Args: { p_kind: string; p_member: string }
        Returns: boolean
      }
      forum_recount_category: {
        Args: { p_category: string }
        Returns: undefined
      }
      forum_recount_member: { Args: { p_member: string }; Returns: undefined }
      forum_recount_topic: { Args: { p_topic: string }; Returns: undefined }
      forum_similar_documents: {
        Args: {
          kinds: string[]
          match_count: number
          p_kind: string
          p_ref: string
        }
        Returns: {
          kind: string
          ref_id: string
          similarity: number
        }[]
      }
      forum_topic_touch_views: { Args: { p_topic: string }; Returns: undefined }
      generate_email_verification_token: {
        Args: { user_id: string }
        Returns: string
      }
      has_pizzeria_section: {
        Args: { pid: string; sects: string[] }
        Returns: boolean
      }
      is_admin: { Args: never; Returns: boolean }
      is_pizzaiolo_account: { Args: never; Returns: boolean }
      is_pizzeria_member: { Args: { pid: string }; Returns: boolean }
      is_pizzeria_owner: { Args: { pid: string }; Returns: boolean }
      is_platform_admin: { Args: never; Returns: boolean }
      list_device_sessions: {
        Args: never
        Returns: {
          city: string
          country: string
          created_at: string
          id: string
          ip: string
          is_active: boolean
          is_current: boolean
          last_seen_at: string
          region: string
          revoked_at: string
          user_agent: string
        }[]
      }
      next_email_slot: { Args: never; Returns: string }
      next_subscription_invoice_no: { Args: never; Returns: string }
      owns_pizzeria: { Args: { pid: string }; Returns: boolean }
      pizzeria_is_published: { Args: { pid: string }; Returns: boolean }
      pizzeria_slug_for_domain: { Args: { d: string }; Returns: string }
      prospect_lead_facets: {
        Args: never
        Returns: {
          facet: string
          n: number
          value: string
        }[]
      }
      prospect_lead_import: {
        Args: { payload: Json }
        Returns: {
          created: number
          updated: number
        }[]
      }
      refresh_menu_item_rating: { Args: { mid: string }; Returns: undefined }
      revoke_device_session: {
        Args: { p_session_id: string }
        Returns: boolean
      }
      revoke_other_device_sessions: { Args: never; Returns: number }
      touch_device_session: {
        Args: {
          p_city: string
          p_country: string
          p_ip: string
          p_region: string
          p_user_agent: string
        }
        Returns: undefined
      }
      verify_email_token: {
        Args: { token: string }
        Returns: {
          message: string
          success: boolean
          user_id: string
        }[]
      }
    }
    Enums: {
      user_role: "patient" | "clinician" | "admin"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
    Enums: {
      user_role: ["patient", "clinician", "admin"],
    },
  },
} as const

