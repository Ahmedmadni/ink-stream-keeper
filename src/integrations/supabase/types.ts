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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      attachments: {
        Row: {
          created_at: string
          id: string
          mime_type: string
          name: string
          note_id: string
          size_bytes: number
          storage_path: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mime_type: string
          name: string
          note_id: string
          size_bytes?: number
          storage_path: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          mime_type?: string
          name?: string
          note_id?: string
          size_bytes?: number
          storage_path?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attachments_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          color: string
          created_at: string
          icon: string
          id: string
          locked: boolean
          name: string
          sort_order: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          icon?: string
          id?: string
          locked?: boolean
          name: string
          sort_order?: number
          user_id: string
        }
        Update: {
          color?: string
          created_at?: string
          icon?: string
          id?: string
          locked?: boolean
          name?: string
          sort_order?: number
          user_id?: string
        }
        Relationships: []
      }
      item_activity: {
        Row: {
          action: string
          created_at: string
          id: string
          item_id: string
          item_type: string
          meta: NonNullable<Json>
          parent_id: string | null
          parent_type: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: string
          item_id: string
          item_type: string
          meta?: NonNullable<Json>
          parent_id?: string | null
          parent_type?: string | null
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          item_id?: string
          item_type?: string
          meta?: NonNullable<Json>
          parent_id?: string | null
          parent_type?: string | null
          user_id?: string
        }
        Relationships: []
      }
      item_attachments: {
        Row: {
          created_at: string
          id: string
          item_id: string
          item_type: string
          mime_type: string
          name: string
          size_bytes: number
          storage_path: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          item_id: string
          item_type: string
          mime_type: string
          name: string
          size_bytes: number
          storage_path: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          item_id?: string
          item_type?: string
          mime_type?: string
          name?: string
          size_bytes?: number
          storage_path?: string
          user_id?: string
        }
        Relationships: []
      }
      item_comments: {
        Row: {
          body: string
          created_at: string
          id: string
          item_id: string
          item_type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          item_id: string
          item_type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          item_id?: string
          item_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notes: {
        Row: {
          archived: boolean
          category_id: string | null
          content: string
          created_at: string
          emoji: string | null
          favorite: boolean
          id: string
          pinned: boolean
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          category_id?: string | null
          content?: string
          created_at?: string
          emoji?: string | null
          favorite?: boolean
          id?: string
          pinned?: boolean
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          archived?: boolean
          category_id?: string | null
          content?: string
          created_at?: string
          emoji?: string | null
          favorite?: boolean
          id?: string
          pinned?: boolean
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_links: {
        Row: {
          created_at: string
          id: string
          item_id: string
          item_type: string
          label: string | null
          plan_id: string
          position: number
          url: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          item_id: string
          item_type: string
          label?: string | null
          plan_id: string
          position?: number
          url?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          item_id?: string
          item_type?: string
          label?: string | null
          plan_id?: string
          position?: number
          url?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_links_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plan_stats"
            referencedColumns: ["plan_id"]
          },
          {
            foreignKeyName: "plan_links_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_stages: {
        Row: {
          created_at: string
          description: string | null
          end_date: string | null
          id: string
          name: string
          plan_id: string
          position: number
          progress: number
          start_date: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          end_date?: string | null
          id?: string
          name: string
          plan_id: string
          position?: number
          progress?: number
          start_date?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          end_date?: string | null
          id?: string
          name?: string
          plan_id?: string
          position?: number
          progress?: number
          start_date?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_stages_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plan_stats"
            referencedColumns: ["plan_id"]
          },
          {
            foreignKeyName: "plan_stages_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_steps: {
        Row: {
          created_at: string
          done: boolean
          done_at: string | null
          duration: number | null
          id: string
          name: string
          notes: string | null
          plan_id: string
          position: number
          stage_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done?: boolean
          done_at?: string | null
          duration?: number | null
          id?: string
          name: string
          notes?: string | null
          plan_id: string
          position?: number
          stage_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          done?: boolean
          done_at?: string | null
          duration?: number | null
          id?: string
          name?: string
          notes?: string | null
          plan_id?: string
          position?: number
          stage_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_steps_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plan_stats"
            referencedColumns: ["plan_id"]
          },
          {
            foreignKeyName: "plan_steps_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_steps_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "plan_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          ai_meta: NonNullable<Json>
          archived_at: string | null
          budget: number | null
          color: string | null
          created_at: string
          currency: string | null
          description: string | null
          end_date: string | null
          estimated_duration: number | null
          icon: string | null
          id: string
          is_favorite: boolean
          notes: string | null
          objective: string | null
          priority: string
          progress: number
          start_date: string | null
          status: string
          tags: string[]
          title: string
          type: string
          type_data: NonNullable<Json>
          updated_at: string
          user_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          ai_meta?: NonNullable<Json>
          archived_at?: string | null
          budget?: number | null
          color?: string | null
          created_at?: string
          currency?: string | null
          description?: string | null
          end_date?: string | null
          estimated_duration?: number | null
          icon?: string | null
          id?: string
          is_favorite?: boolean
          notes?: string | null
          objective?: string | null
          priority?: string
          progress?: number
          start_date?: string | null
          status?: string
          tags?: string[]
          title: string
          type?: string
          type_data?: NonNullable<Json>
          updated_at?: string
          user_id: string
          workspace_id?: string | null
        }
        Update: {
          ai_meta?: NonNullable<Json>
          archived_at?: string | null
          budget?: number | null
          color?: string | null
          created_at?: string
          currency?: string | null
          description?: string | null
          end_date?: string | null
          estimated_duration?: number | null
          icon?: string | null
          id?: string
          is_favorite?: boolean
          notes?: string | null
          objective?: string | null
          priority?: string
          progress?: number
          start_date?: string | null
          status?: string
          tags?: string[]
          title?: string
          type?: string
          type_data?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "plans_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace_stats"
            referencedColumns: ["workspace_id"]
          },
          {
            foreignKeyName: "plans_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          id: string
          language: string
          theme: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id: string
          language?: string
          theme?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          language?: string
          theme?: string
          updated_at?: string
        }
        Relationships: []
      }
      purchase_items: {
        Row: {
          actual_price: number | null
          barcode: string | null
          brand: string | null
          created_at: string
          expected_price: number
          id: string
          image_url: string | null
          notes: string | null
          purchase_list_id: string
          purchased: boolean
          purchased_at: string | null
          quantity: number
          sort_order: number
          store_name: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actual_price?: number | null
          barcode?: string | null
          brand?: string | null
          created_at?: string
          expected_price?: number
          id?: string
          image_url?: string | null
          notes?: string | null
          purchase_list_id: string
          purchased?: boolean
          purchased_at?: string | null
          quantity?: number
          sort_order?: number
          store_name?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          actual_price?: number | null
          barcode?: string | null
          brand?: string | null
          created_at?: string
          expected_price?: number
          id?: string
          image_url?: string | null
          notes?: string | null
          purchase_list_id?: string
          purchased?: boolean
          purchased_at?: string | null
          quantity?: number
          sort_order?: number
          store_name?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_items_purchase_list_id_fkey"
            columns: ["purchase_list_id"]
            isOneToOne: false
            referencedRelation: "purchase_list_stats"
            referencedColumns: ["purchase_list_id"]
          },
          {
            foreignKeyName: "purchase_items_purchase_list_id_fkey"
            columns: ["purchase_list_id"]
            isOneToOne: false
            referencedRelation: "purchase_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_lists: {
        Row: {
          budget: number
          category_id: string | null
          created_at: string
          currency: string
          description: string | null
          end_date: string | null
          id: string
          notes: string | null
          priority: string
          start_date: string | null
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          budget?: number
          category_id?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          end_date?: string | null
          id?: string
          notes?: string | null
          priority?: string
          start_date?: string | null
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          budget?: number
          category_id?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          end_date?: string | null
          id?: string
          notes?: string | null
          priority?: string
          start_date?: string | null
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_lists_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      smart_collections: {
        Row: {
          color: string
          created_at: string
          filters: NonNullable<Json>
          icon: string
          id: string
          item_type: string
          name: string
          position: number
          updated_at: string
          user_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          filters?: NonNullable<Json>
          icon?: string
          id?: string
          item_type: string
          name: string
          position?: number
          updated_at?: string
          user_id: string
          workspace_id?: string | null
        }
        Update: {
          color?: string
          created_at?: string
          filters?: NonNullable<Json>
          icon?: string
          id?: string
          item_type?: string
          name?: string
          position?: number
          updated_at?: string
          user_id?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "smart_collections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace_stats"
            referencedColumns: ["workspace_id"]
          },
          {
            foreignKeyName: "smart_collections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sub_items: {
        Row: {
          converted_task_id: string | null
          created_at: string
          depth: number
          description: string | null
          done: boolean
          done_at: string | null
          end_at: string | null
          id: string
          meta: NonNullable<Json>
          notes: string | null
          parent_id: string
          parent_item_id: string | null
          parent_type: string
          position: number
          priority: string
          progress: number
          reminder_at: string | null
          start_at: string | null
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          converted_task_id?: string | null
          created_at?: string
          depth?: number
          description?: string | null
          done?: boolean
          done_at?: string | null
          end_at?: string | null
          id?: string
          meta?: NonNullable<Json>
          notes?: string | null
          parent_id: string
          parent_item_id?: string | null
          parent_type: string
          position?: number
          priority?: string
          progress?: number
          reminder_at?: string | null
          start_at?: string | null
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          converted_task_id?: string | null
          created_at?: string
          depth?: number
          description?: string | null
          done?: boolean
          done_at?: string | null
          end_at?: string | null
          id?: string
          meta?: NonNullable<Json>
          notes?: string | null
          parent_id?: string
          parent_item_id?: string | null
          parent_type?: string
          position?: number
          priority?: string
          progress?: number
          reminder_at?: string | null
          start_at?: string | null
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sub_items_parent_item_id_fkey"
            columns: ["parent_item_id"]
            isOneToOne: false
            referencedRelation: "sub_items"
            referencedColumns: ["id"]
          },
        ]
      }
      subtasks: {
        Row: {
          created_at: string
          done: boolean
          due_at: string | null
          id: string
          sort_order: number
          task_id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done?: boolean
          due_at?: string | null
          id?: string
          sort_order?: number
          task_id: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          done?: boolean
          due_at?: string | null
          id?: string
          sort_order?: number
          task_id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subtasks_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_checklist: {
        Row: {
          created_at: string
          done: boolean
          id: string
          sort_order: number
          task_id: string
          text: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done?: boolean
          id?: string
          sort_order?: number
          task_id: string
          text: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          done?: boolean
          id?: string
          sort_order?: number
          task_id?: string
          text?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_checklist_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          category_id: string | null
          created_at: string
          description: string | null
          done: boolean
          due_at: string | null
          id: string
          links: string[]
          notes: string | null
          priority: string
          progress: number
          recurrence: string
          reminder_at: string | null
          start_at: string | null
          status: string
          tags: string[]
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          created_at?: string
          description?: string | null
          done?: boolean
          due_at?: string | null
          id?: string
          links?: string[]
          notes?: string | null
          priority?: string
          progress?: number
          recurrence?: string
          reminder_at?: string | null
          start_at?: string | null
          status?: string
          tags?: string[]
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category_id?: string | null
          created_at?: string
          description?: string | null
          done?: boolean
          due_at?: string | null
          id?: string
          links?: string[]
          notes?: string | null
          priority?: string
          progress?: number
          recurrence?: string
          reminder_at?: string | null
          start_at?: string | null
          status?: string
          tags?: string[]
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      vault_categories: {
        Row: {
          color: string
          created_at: string
          icon: string
          id: string
          name: string
          sort_order: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          icon?: string
          id?: string
          name: string
          sort_order?: number
          user_id: string
        }
        Update: {
          color?: string
          created_at?: string
          icon?: string
          id?: string
          name?: string
          sort_order?: number
          user_id?: string
        }
        Relationships: []
      }
      vault_entries: {
        Row: {
          category_id: string | null
          created_at: string
          id: string
          label: string
          notes: string
          password_ct: string
          password_iv: string
          updated_at: string
          url: string
          user_id: string
          username: string
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          created_at?: string
          id?: string
          label: string
          notes?: string
          password_ct: string
          password_iv: string
          updated_at?: string
          url?: string
          user_id: string
          username?: string
        }
        Update: {
          category_id?: string | null
          created_at?: string
          id?: string
          label?: string
          notes?: string
          password_ct?: string
          password_iv?: string
          updated_at?: string
          url?: string
          user_id?: string
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "vault_entries_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "vault_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      vault_settings: {
        Row: {
          created_at: string
          kdf_salt: string
          updated_at: string
          user_id: string
          verifier_ct: string
          verifier_iv: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          kdf_salt: string
          updated_at?: string
          user_id: string
          verifier_ct: string
          verifier_iv: string
        }
        Update: {
          created_at?: string
          kdf_salt?: string
          updated_at?: string
          user_id?: string
          verifier_ct?: string
          verifier_iv?: string
        }
        Relationships: []
      }
      workspace_activity: {
        Row: {
          action: string
          created_at: string
          id: string
          item_id: string | null
          item_type: string | null
          meta: NonNullable<Json>
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: string
          item_id?: string | null
          item_type?: string | null
          meta?: NonNullable<Json>
          user_id: string
          workspace_id: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          item_id?: string | null
          item_type?: string | null
          meta?: NonNullable<Json>
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_activity_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace_stats"
            referencedColumns: ["workspace_id"]
          },
          {
            foreignKeyName: "workspace_activity_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_items: {
        Row: {
          added_at: string
          id: string
          item_id: string
          item_type: string
          position: number
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          id?: string
          item_id: string
          item_type: string
          position?: number
          user_id: string
          workspace_id: string
        }
        Update: {
          added_at?: string
          id?: string
          item_id?: string
          item_type?: string
          position?: number
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace_stats"
            referencedColumns: ["workspace_id"]
          },
          {
            foreignKeyName: "workspace_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_links: {
        Row: {
          created_at: string
          description: string | null
          favicon: string | null
          id: string
          position: number
          title: string
          updated_at: string
          url: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          favicon?: string | null
          id?: string
          position?: number
          title: string
          updated_at?: string
          url: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          favicon?: string | null
          id?: string
          position?: number
          title?: string
          updated_at?: string
          url?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_links_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace_stats"
            referencedColumns: ["workspace_id"]
          },
          {
            foreignKeyName: "workspace_links_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          archived: boolean
          color: string
          cover_url: string | null
          created_at: string
          description: string | null
          end_date: string | null
          favorite: boolean
          icon: string
          id: string
          name: string
          position: number
          start_date: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          color?: string
          cover_url?: string | null
          created_at?: string
          description?: string | null
          end_date?: string | null
          favorite?: boolean
          icon?: string
          id?: string
          name: string
          position?: number
          start_date?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          archived?: boolean
          color?: string
          cover_url?: string | null
          created_at?: string
          description?: string | null
          end_date?: string | null
          favorite?: boolean
          icon?: string
          id?: string
          name?: string
          position?: number
          start_date?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      plan_stats: {
        Row: {
          computed_progress: number | null
          link_count: number | null
          plan_id: string | null
          stage_count: number | null
          stage_done: number | null
          step_count: number | null
          step_done: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      purchase_list_stats: {
        Row: {
          actual_total: number | null
          expected_total: number | null
          items_count: number | null
          progress: number | null
          purchase_list_id: string | null
          purchased_count: number | null
          remaining_amount: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      workspace_stats: {
        Row: {
          done_tasks: number | null
          goals_count: number | null
          items_count: number | null
          last_activity: string | null
          learning_count: number | null
          maintenance_count: number | null
          notes_count: number | null
          progress: number | null
          projects_count: number | null
          purchases_count: number | null
          tasks_count: number | null
          total_tasks: number | null
          travel_count: number | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      memoflow_backup_tables_v1: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      memoflow_export_v1: { Args: Record<PropertyKey, never>; Returns: Json }
      memoflow_next_task_time: {
        Args: { recurrence: string; value: string }
        Returns: string
      }
      memoflow_restore_v1: {
        Args: { expected_account: string; payload: Json }
        Returns: Json
      }
      memoflow_sync_task_checklist: {
        Args: { owner_id: string; task_id: string }
        Returns: undefined
      }
      memoflow_task_completion_guard_v1: {
        Args: Record<PropertyKey, never>
        Returns: boolean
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
  public: {
    Enums: {},
  },
} as const
