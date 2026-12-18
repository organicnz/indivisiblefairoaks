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

      coalition_links: {
        Row: {
          badge: string | null
          category: string
          created_at: string
          description: string
          name: string
          slug: string
          sort_order: number
          url: string
        }
        ComputedFields: never
        Insert: {
          badge?: string | null
          category?: string
          created_at?: string
          description?: string
          name: string
          slug: string
          sort_order?: number
          url?: string
        }
        Update: {
          badge?: string | null
          category?: string
          created_at?: string
          description?: string
          name?: string
          slug?: string
          sort_order?: number
          url?: string
        }
        Relationships: []
      }
      contact_submissions: {
        Row: {
          consent_to_email: boolean
          created_at: string | null
          email: string
          email_sent_at: string | null
          id: number
          message: string
          name: string
          wants_copy: boolean | null
        }
        ComputedFields: never
        Insert: {
          consent_to_email?: boolean
          created_at?: string | null
          email: string
          email_sent_at?: string | null
          id?: number
          message: string
          name: string
          wants_copy?: boolean | null
        }
        Update: {
          consent_to_email?: boolean
          created_at?: string | null
          email?: string
          email_sent_at?: string | null
          id?: number
          message?: string
          name?: string
          wants_copy?: boolean | null
        }
        Relationships: []
      }
      content: {
        Row: {
          body: string | null
          created_at: string | null
          excerpt: string | null
          featured_image: string | null
          id: number
          metadata: Json | null
          published_at: string | null
          search_vector: unknown
          slug: string
          status: string | null
          title: string
          type: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string | null
          excerpt?: string | null
          featured_image?: string | null
          id?: number
          metadata?: Json | null
          published_at?: string | null
          search_vector?: never
          slug: string
          status?: string | null
          title: string
          type?: string | null
          updated_at?: string | null
        }
        Update: {
          body?: string | null
          created_at?: string | null
          excerpt?: string | null
          featured_image?: string | null
          id?: number
          metadata?: Json | null
          published_at?: string | null
          search_vector?: never
          slug?: string
          status?: string | null
          title?: string
          type?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      content_media: {
        Row: {
          alt_text: string | null
          caption: string | null
          content_id: number
          created_at: string
          folder: string
          height: number | null
          id: string
          mime_type: string
          name: string
          path: string
          size: number
          sort_order: number
          updated_at: string
          url: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          caption?: string | null
          content_id: number
          created_at?: string
          folder?: string
          height?: number | null
          id?: string
          mime_type: string
          name: string
          path: string
          size: number
          sort_order?: number
          updated_at?: string
          url: string
          width?: number | null
        }
        Update: {
          alt_text?: string | null
          caption?: string | null
          content_id?: number
          created_at?: string
          folder?: string
          height?: number | null
          id?: string
          mime_type?: string
          name?: string
          path?: string
          size?: number
          sort_order?: number
          updated_at?: string
          url?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "content_media_content_id_fkey"
            columns: ["content_id"]
            isOneToOne: false
            referencedRelation: "content"
            referencedColumns: ["id"]
          },
        ]
      }
      content_redirects: {
        Row: {
          content_id: number
          created_at: string
          destination_slug: string
          source_slug: string
        }
        ComputedFields: never
        Insert: {
          content_id: number
          created_at?: string
          destination_slug: string
          source_slug: string
        }
        Update: {
          content_id?: number
          created_at?: string
          destination_slug?: string
          source_slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_redirects_content_id_fkey"
            columns: ["content_id"]
            isOneToOne: false
            referencedRelation: "content"
            referencedColumns: ["id"]
          },
        ]
      }
      content_revisions: {
        Row: {
          body: string | null
          content_id: number
          created_at: string
          created_by: string | null
          excerpt: string | null
          featured_image: string | null
          id: number
          metadata: NonNullable<Json>
          published_at: string | null
          slug: string | null
          status: string | null
          title: string | null
          type: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          content_id: number
          created_at?: string
          created_by?: string | null
          excerpt?: string | null
          featured_image?: string | null
          id?: number
          metadata?: NonNullable<Json>
          published_at?: string | null
          slug?: string | null
          status?: string | null
          title?: string | null
          type?: string | null
        }
        Update: {
          body?: string | null
          content_id?: number
          created_at?: string
          created_by?: string | null
          excerpt?: string | null
          featured_image?: string | null
          id?: number
          metadata?: NonNullable<Json>
          published_at?: string | null
          slug?: string | null
          status?: string | null
          title?: string | null
          type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_revisions_content_id_fkey"
            columns: ["content_id"]
            isOneToOne: false
            referencedRelation: "content"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_activities: {
        Row: {
          contact_id: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          metadata: NonNullable<Json>
          title: string
          type: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          metadata?: NonNullable<Json>
          title: string
          type: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          metadata?: NonNullable<Json>
          title?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_activities_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_broadcast_recipients: {
        Row: {
          accepted_at: string | null
          broadcast_id: string
          contact_id: string | null
          created_at: string
          email: string
          failed_at: string | null
          id: string
          provider_id: string | null
          reason: string | null
          recipient_name: string | null
          status: string
          suppressed_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          broadcast_id: string
          contact_id?: string | null
          created_at?: string
          email: string
          failed_at?: string | null
          id?: string
          provider_id?: string | null
          reason?: string | null
          recipient_name?: string | null
          status: string
          suppressed_at?: string | null
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          broadcast_id?: string
          contact_id?: string | null
          created_at?: string
          email?: string
          failed_at?: string | null
          id?: string
          provider_id?: string | null
          reason?: string | null
          recipient_name?: string | null
          status?: string
          suppressed_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_broadcast_recipients_broadcast_id_fkey"
            columns: ["broadcast_id"]
            isOneToOne: false
            referencedRelation: "crm_broadcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_broadcast_recipients_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_broadcasts: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          dispatched_at: string | null
          failed_count: number
          id: string
          marked_failed_at: string | null
          marked_failed_by: string | null
          recipient_count: number
          sent_at: string | null
          sent_count: number
          source_newsletter_slug: string | null
          status: string
          subject: string
          target_districts: string[]
          target_status: string[]
          target_tags: string[]
          test_only: boolean
          test_recipient: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          dispatched_at?: string | null
          failed_count?: number
          id?: string
          marked_failed_at?: string | null
          marked_failed_by?: string | null
          recipient_count?: number
          sent_at?: string | null
          sent_count?: number
          source_newsletter_slug?: string | null
          status?: string
          subject: string
          target_districts?: string[]
          target_status?: string[]
          target_tags?: string[]
          test_only?: boolean
          test_recipient?: string | null
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          dispatched_at?: string | null
          failed_count?: number
          id?: string
          marked_failed_at?: string | null
          marked_failed_by?: string | null
          recipient_count?: number
          sent_at?: string | null
          sent_count?: number
          source_newsletter_slug?: string | null
          status?: string
          subject?: string
          target_districts?: string[]
          target_status?: string[]
          target_tags?: string[]
          test_only?: boolean
          test_recipient?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_broadcasts_marked_failed_actor_fk"
            columns: ["marked_failed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_contacts: {
        Row: {
          address: string | null
          city: string | null
          created_at: string
          district: string | null
          do_not_email: boolean | null
          email: string
          first_name: string | null
          id: string
          is_donor: boolean | null
          last_contacted_at: string | null
          last_engaged_at: string | null
          last_inbound_at: string | null
          last_name: string | null
          last_outbound_at: string | null
          newsletter_confirm_expires_at: string | null
          newsletter_confirm_token: string | null
          newsletter_confirmation_sent_at: string | null
          newsletter_confirmed_at: string | null
          notes: string | null
          phone: string | null
          search_vector: unknown
          source: string
          status: string
          tags: string[]
          total_donated_cents: number
          unsubscribe_token: string
          unsubscribed_at: string | null
          updated_at: string
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string | null
          created_at?: string
          district?: string | null
          do_not_email?: boolean | null
          email: string
          first_name?: string | null
          id?: string
          is_donor?: never
          last_contacted_at?: string | null
          last_engaged_at?: never
          last_inbound_at?: string | null
          last_name?: string | null
          last_outbound_at?: string | null
          newsletter_confirm_expires_at?: string | null
          newsletter_confirm_token?: string | null
          newsletter_confirmation_sent_at?: string | null
          newsletter_confirmed_at?: string | null
          notes?: string | null
          phone?: string | null
          search_vector?: never
          source?: string
          status?: string
          tags?: string[]
          total_donated_cents?: number
          unsubscribe_token?: string
          unsubscribed_at?: string | null
          updated_at?: string
          zip_code?: string | null
        }
        Update: {
          address?: string | null
          city?: string | null
          created_at?: string
          district?: string | null
          do_not_email?: boolean | null
          email?: string
          first_name?: string | null
          id?: string
          is_donor?: never
          last_contacted_at?: string | null
          last_engaged_at?: never
          last_inbound_at?: string | null
          last_name?: string | null
          last_outbound_at?: string | null
          newsletter_confirm_expires_at?: string | null
          newsletter_confirm_token?: string | null
          newsletter_confirmation_sent_at?: string | null
          newsletter_confirmed_at?: string | null
          notes?: string | null
          phone?: string | null
          search_vector?: never
          source?: string
          status?: string
          tags?: string[]
          total_donated_cents?: number
          unsubscribe_token?: string
          unsubscribed_at?: string | null
          updated_at?: string
          zip_code?: string | null
        }
        Relationships: []
      }
      crm_email_events: {
        Row: {
          broadcast_id: string | null
          contact_id: string
          created_at: string
          event_type: string
          id: string
          metadata: NonNullable<Json>
          occurred_at: string
          provider_id: string | null
          svix_id: string | null
        }
        ComputedFields: never
        Insert: {
          broadcast_id?: string | null
          contact_id: string
          created_at?: string
          event_type: string
          id?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          provider_id?: string | null
          svix_id?: string | null
        }
        Update: {
          broadcast_id?: string | null
          contact_id?: string
          created_at?: string
          event_type?: string
          id?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          provider_id?: string | null
          svix_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_email_events_broadcast_id_fkey"
            columns: ["broadcast_id"]
            isOneToOne: false
            referencedRelation: "crm_broadcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_email_events_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_segments: {
        Row: {
          consent: string | null
          created_at: string
          districts: string[]
          id: string
          name: string
          query: string
          statuses: string[]
          tags: string[]
        }
        ComputedFields: never
        Insert: {
          consent?: string | null
          created_at?: string
          districts?: string[]
          id?: string
          name: string
          query?: string
          statuses?: string[]
          tags?: string[]
        }
        Update: {
          consent?: string | null
          created_at?: string
          districts?: string[]
          id?: string
          name?: string
          query?: string
          statuses?: string[]
          tags?: string[]
        }
        Relationships: []
      }
      crm_tasks: {
        Row: {
          completed_at: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          details: string | null
          due_at: string | null
          id: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          details?: string | null
          due_at?: string | null
          id?: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          details?: string | null
          due_at?: string | null
          id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_tasks_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      data_points: {
        Row: {
          content_type: string
          created_at: string
          group_name: string
          key: string
          label: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          content_type?: string
          created_at?: string
          group_name?: string
          key: string
          label?: string
          updated_at?: string
          value: string
        }
        Update: {
          content_type?: string
          created_at?: string
          group_name?: string
          key?: string
          label?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      error_reports: {
        Row: {
          category: string
          component_stack: string | null
          created_at: string
          digest: string | null
          fingerprint: string
          id: number
          message: string
          path: string | null
          stack: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          component_stack?: string | null
          created_at?: string
          digest?: string | null
          fingerprint: string
          id?: never
          message: string
          path?: string | null
          stack?: string | null
          user_agent?: string | null
        }
        Update: {
          category?: string
          component_stack?: string | null
          created_at?: string
          digest?: string | null
          fingerprint?: string
          id?: never
          message?: string
          path?: string | null
          stack?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      events: {
        Row: {
          address: string
          category: string
          created_at: string
          date_label: string
          description: string
          ends_at: string | null
          external_id: string | null
          external_url: string | null
          highlight: boolean
          is_hidden: boolean
          last_synced_at: string | null
          location_name: string
          rsvp_url: string
          slug: string
          sort_order: number
          source: string
          starts_at: string | null
          sync_locked: boolean
          time_label: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          category: string
          created_at?: string
          date_label: string
          description?: string
          ends_at?: string | null
          external_id?: string | null
          external_url?: string | null
          highlight?: boolean
          is_hidden?: boolean
          last_synced_at?: string | null
          location_name?: string
          rsvp_url?: string
          slug: string
          sort_order?: number
          source?: string
          starts_at?: string | null
          sync_locked?: boolean
          time_label: string
          title: string
          updated_at?: string
        }
        Update: {
          address?: string
          category?: string
          created_at?: string
          date_label?: string
          description?: string
          ends_at?: string | null
          external_id?: string | null
          external_url?: string | null
          highlight?: boolean
          is_hidden?: boolean
          last_synced_at?: string | null
          location_name?: string
          rsvp_url?: string
          slug?: string
          sort_order?: number
          source?: string
          starts_at?: string | null
          sync_locked?: boolean
          time_label?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      faqs: {
        Row: {
          answer: string
          category: string
          created_at: string
          id: number
          question: string
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer: string
          category?: string
          created_at?: string
          id?: never
          question: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          answer?: string
          category?: string
          created_at?: string
          id?: never
          question?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      gallery_photos: {
        Row: {
          alt: string
          caption: string
          category: string
          created_at: string
          date_label: string
          id: number
          is_hero: boolean
          is_pair: boolean
          location: string
          photographer: string
          sign_quote: string | null
          slug: string
          sort_order: number
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          alt?: string
          caption?: string
          category?: string
          created_at?: string
          date_label?: string
          id?: number
          is_hero?: boolean
          is_pair?: boolean
          location?: string
          photographer?: string
          sign_quote?: string | null
          slug: string
          sort_order?: number
          storage_path: string
        }
        Update: {
          alt?: string
          caption?: string
          category?: string
          created_at?: string
          date_label?: string
          id?: number
          is_hero?: boolean
          is_pair?: boolean
          location?: string
          photographer?: string
          sign_quote?: string | null
          slug?: string
          sort_order?: number
          storage_path?: string
        }
        Relationships: []
      }
      newsletters: {
        Row: {
          archive_url: string | null
          body: string
          created_at: string
          date_label: string
          description: string
          pdf_url: string | null
          published_at: string | null
          slug: string
          sort_order: number
          title: string
          topics: string[]
        }
        ComputedFields: never
        Insert: {
          archive_url?: string | null
          body?: string
          created_at?: string
          date_label?: string
          description?: string
          pdf_url?: string | null
          published_at?: string | null
          slug: string
          sort_order?: number
          title: string
          topics?: string[]
        }
        Update: {
          archive_url?: string | null
          body?: string
          created_at?: string
          date_label?: string
          description?: string
          pdf_url?: string | null
          published_at?: string | null
          slug?: string
          sort_order?: number
          title?: string
          topics?: string[]
        }
        Relationships: []
      }
      partners: {
        Row: {
          category: string
          created_at: string
          description: string
          name: string
          slug: string
          sort_order: number
          url: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          description?: string
          name: string
          slug: string
          sort_order?: number
          url?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          name?: string
          slug?: string
          sort_order?: number
          url?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          first_name: string | null
          full_name: string | null
          id: string
          is_admin: boolean | null
          last_name: string | null
          settings: Json | null
          updated_at: string | null
          user_id: string | null
          username: string | null
          website: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          first_name?: string | null
          full_name?: string | null
          id: string
          is_admin?: boolean | null
          last_name?: string | null
          settings?: Json | null
          updated_at?: string | null
          user_id?: string | null
          username?: string | null
          website?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          first_name?: string | null
          full_name?: string | null
          id?: string
          is_admin?: boolean | null
          last_name?: string | null
          settings?: Json | null
          updated_at?: string | null
          user_id?: string | null
          username?: string | null
          website?: string | null
        }
        Relationships: []
      }
      registration_contexts: {
        Row: {
          accept_language: string | null
          browser_location: Json | null
          client: Json
          created_at: string
          email: string
          geo: Json
          ip: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          accept_language?: string | null
          browser_location?: Json | null
          client?: Json
          created_at?: string
          email: string
          geo?: Json
          ip?: string | null
          user_agent?: string | null
        }
        Update: {
          accept_language?: string | null
          browser_location?: Json | null
          client?: Json
          created_at?: string
          email?: string
          geo?: Json
          ip?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      registration_notifications: {
        Row: {
          created_at: string
          email: string | null
          email_sent_at: string | null
          id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          email_sent_at?: string | null
          id?: number
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          email_sent_at?: string | null
          id?: number
          user_id?: string
        }
        Relationships: []
      }
      search_rate_limit: {
        Row: {
          created_at: string
          id: number
          ip: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          ip: string
        }
        Update: {
          created_at?: string
          id?: number
          ip?: string
        }
        Relationships: []
      }
      walle_knowledge_snapshots: {
        Row: {
          content_hash: string
          payload: NonNullable<Json>
          record_count: number
          refreshed_at: string
          source_key: string
        }
        ComputedFields: never
        Insert: {
          content_hash: string
          payload?: NonNullable<Json>
          record_count?: number
          refreshed_at?: string
          source_key: string
        }
        Update: {
          content_hash?: string
          payload?: NonNullable<Json>
          record_count?: number
          refreshed_at?: string
          source_key?: string
        }
        Relationships: []
      }
    }
    Views: {
      ice_crawl_health: {
        Row: {
          active_alert_count: number | null
          active_alerts: Json | null
          checked_at: string | null
          last_discovery_at: string | null
          last_scan_at: string | null
          last_source_crawl_at: string | null
          last_source_crawl_attempt_at: string | null
          last_source_crawl_reports: number | null
          last_source_crawl_status: string | null
          provider_throttle_kind: string | null
          provider_throttle_reason: string | null
          provider_throttled_until: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      ice_cron_health: {
        Row: {
          active: boolean | null
          jobid: number | null
          jobname: string | null
          last_end: string | null
          last_message: string | null
          last_start: string | null
          last_status: string | null
          schedule: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      ice_provider_gate: {
        Row: {
          kind: string | null
          reason: string | null
          until: string | null
        }
        ComputedFields: never
        Insert: {
          kind?: string | null
          reason?: string | null
          until?: string | null
        }
        Update: {
          kind?: string | null
          reason?: string | null
          until?: string | null
        }
        Relationships: []
      }
      ice_scan_health: {
        Row: {
          checked_at: string | null
          deferred_runs_24h: number | null
          evidence_images: number | null
          last_deferred_at: string | null
          last_discovery_at: string | null
          last_failed_at: string | null
          last_finished_at: string | null
          last_image_at: string | null
          last_intake_at: string | null
          pending_discoveries: number | null
          provider_cooldowns: Json | null
          provider_throttle_kind: string | null
          provider_throttle_reason: string | null
          provider_throttled_until: string | null
          unconfirmed_reports: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      legacy_public_assets: {
        Row: {
          alt_text: string | null
          byte_size: number | null
          caption: string | null
          drive_id: string | null
          external_url: string | null
          filename: string | null
          height: number | null
          id: string | null
          kind: string | null
          mime_type: string | null
          public_path: string | null
          public_url: string | null
          rights: string | null
          sort_order: number | null
          source_page_path: string | null
          source_url: string | null
          status: string | null
          width: number | null
          youtube_id: string | null
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          byte_size?: number | null
          caption?: string | null
          drive_id?: string | null
          external_url?: string | null
          filename?: string | null
          height?: number | null
          id?: string | null
          kind?: string | null
          mime_type?: string | null
          public_path?: string | null
          public_url?: string | null
          rights?: string | null
          sort_order?: number | null
          source_page_path?: string | null
          source_url?: string | null
          status?: string | null
          width?: number | null
          youtube_id?: string | null
        }
        Update: {
          alt_text?: string | null
          byte_size?: number | null
          caption?: string | null
          drive_id?: string | null
          external_url?: string | null
          filename?: string | null
          height?: number | null
          id?: string | null
          kind?: string | null
          mime_type?: string | null
          public_path?: string | null
          public_url?: string | null
          rights?: string | null
          sort_order?: number | null
          source_page_path?: string | null
          source_url?: string | null
          status?: string | null
          width?: number | null
          youtube_id?: string | null
        }
        Relationships: []
      }
      legacy_public_documents: {
        Row: {
          byte_size: number | null
          category: string | null
          description: string | null
          drive_id: string | null
          external_url: string | null
          file_path: string | null
          id: string | null
          mime_type: string | null
          public_url: string | null
          published_at: string | null
          rights: string | null
          slug: string | null
          sort_order: number | null
          source_page_path: string | null
          title: string | null
          youtube_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      legacy_public_page_links: {
        Row: {
          asset_id: string | null
          href: string | null
          id: string | null
          is_external: boolean | null
          kind: string | null
          label: string | null
          page_id: string | null
          sort_order: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "legacy_page_links_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "legacy_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legacy_page_links_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "legacy_public_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legacy_page_links_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "legacy_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legacy_page_links_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "legacy_public_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      legacy_public_pages: {
        Row: {
          body_text: string | null
          captured_at: string | null
          destination: string | null
          id: string | null
          page_kind: string | null
          sort_order: number | null
          source_path: string | null
          source_url: string | null
          summary: string | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          body_text?: string | null
          captured_at?: string | null
          destination?: string | null
          id?: string | null
          page_kind?: string | null
          sort_order?: number | null
          source_path?: string | null
          source_url?: string | null
          summary?: string | null
          title?: string | null
        }
        Update: {
          body_text?: string | null
          captured_at?: string | null
          destination?: string | null
          id?: string | null
          page_kind?: string | null
          sort_order?: number | null
          source_path?: string | null
          source_url?: string | null
          summary?: string | null
          title?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      apply_ice_discovery_triage: { Args: { p_rows: Json }; Returns: number }
      consume_email_mfa_challenge: {
        Args: { p_code_hash: string; p_id: string }
        Returns: {
          challenge_email: string
          challenge_purpose: string
          challenge_user_id: string
          was_consumed: boolean
        }[]
      }
      crm_broadcast_followups: {
        Args: { p_broadcast_id: string; p_limit?: number; p_offset?: number }
        Returns: {
          contact_id: string
          email: string
          failed_at: string
          provider_id: string
          reason: string
          recipient_name: string
          status: string
          suppressed_at: string
          total_count: number
          updated_at: string
        }[]
      }
      crm_broadcast_metrics: {
        Args: { p_broadcast_ids: string[] }
        Returns: {
          accepted_count: number
          broadcast_id: string
          failed_count: number
          pending_count: number
          recipient_count: number
          recorded_count: number
          suppressed_count: number
          unresolved_count: number
        }[]
      }
      crm_broadcast_settle_recipients: {
        Args: { p_broadcast_id: string; p_results: Json }
        Returns: number
      }
      crm_stamp_outbound_contacts: {
        Args: { p_at: string; p_contact_ids: string[] }
        Returns: undefined
      }
      crm_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      crm_sync_historical_records: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      deliver_admin_audit_outbox: {
        Args: { batch_size?: number }
        Returns: number
      }
      ice_alert_consume_rate_limits: {
        Args: {
          p_email_hash: string
          p_email_limit: number
          p_endpoint_hash: string
          p_endpoint_limit: number
          p_global_limit: number
          p_ip_hash: string
          p_ip_limit: number
          p_window_seconds: number
        }
        Returns: {
          allowed: boolean
          limited_scope: string
          retry_after_seconds: number
        }[]
      }
      ice_auto_publish_report: {
        Args: {
          p_lat: number
          p_lng: number
          p_merge_public_id?: string
          p_public_summary: string
          p_report_id: string
        }
        Returns: string
      }
      ice_publish_report: {
        Args: {
          p_lat: number
          p_lng: number
          p_report_id: string
          p_reviewer_id: string
        }
        Returns: string
      }
      ice_scan_claim: {
        Args: { p_job: string; p_lease_seconds?: number }
        Returns: boolean
      }
      ice_scan_release: { Args: { p_job: string }; Returns: undefined }
      insert_ice_crawl_discoveries: { Args: { p_rows: Json }; Returns: number }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_federal_ice_newsroom_url: { Args: { url: string }; Returns: boolean }
      log_audit: {
        Args: {
          p_action: string
          p_ip_address?: string
          p_metadata?: Json
          p_resource_id?: string
          p_resource_type: string
          p_user_agent?: string
          p_user_id: string
        }
        Returns: string
      }
      merge_crm_contacts: {
        Args: { p_actor_id?: string; p_keep_id: string; p_remove_id: string }
        Returns: string
      }
      merge_crm_contacts_legacy: {
        Args: { p_actor_id?: string; p_keep_id: string; p_remove_id: string }
        Returns: string
      }
      record_ice_discovery_attempt: {
        Args: { p_id: string; p_max_attempts?: number; p_note: string }
        Returns: {
          attempt_count: number
          status: string
        }[]
      }
      replace_mfa_recovery_codes: {
        Args: { p_code_hashes: string[]; p_user_id: string }
        Returns: undefined
      }
      requeue_exhausted_ice_crawl_discoveries: {
        Args: { p_cooldown?: string; p_limit?: number; p_max_requeues?: number }
        Returns: {
          requeued: number
          skipped: number
        }[]
      }
      resolve_content_redirect: { Args: { p_slug: string }; Returns: string }
      search_content: {
        Args: { max_rows?: number; search_query: string }
        Returns: {
          created_at: string
          id: number
          rank: number
          slug: string
          title: string
          type: string
        }[]
      }
      submit_contact_submission: {
        Args: {
          p_consent_to_email?: boolean
          p_email: string
          p_message: string
          p_name: string
          p_wants_copy?: boolean
        }
        Returns: number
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
