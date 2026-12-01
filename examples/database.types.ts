// Shape produced by `supabase gen types > database.types.ts` (CLI v3; v2: `supabase gen types typescript --local`).
// Hand-trimmed to the tables in supabase/migrations. Regenerate after schema changes.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: { id: string; username: string | null; full_name: string | null; avatar_url: string | null; updated_at: string }
        Insert: { id: string; username?: string | null; full_name?: string | null; avatar_url?: string | null; updated_at?: string }
        Update: { id?: string; username?: string | null; full_name?: string | null; avatar_url?: string | null; updated_at?: string }
        Relationships: []
      }
      todos: {
        Row: { id: number; user_id: string; title: string; is_done: boolean; created_at: string }
        Insert: { id?: never; user_id?: string; title: string; is_done?: boolean; created_at?: string }
        Update: { id?: never; user_id?: string; title?: string; is_done?: boolean; created_at?: string }
        Relationships: []
      }
      teams: {
        Row: { id: string; name: string; created_by: string; created_at: string }
        Insert: { id?: string; name: string; created_by?: string; created_at?: string }
        Update: { id?: string; name?: string; created_by?: string; created_at?: string }
        Relationships: []
      }
      team_members: {
        Row: { team_id: string; user_id: string; role: string }
        Insert: { team_id: string; user_id: string; role?: string }
        Update: { team_id?: string; user_id?: string; role?: string }
        Relationships: [
          { foreignKeyName: 'team_members_team_id_fkey'; columns: ['team_id']; isOneToOne: false; referencedRelation: 'teams'; referencedColumns: ['id'] },
        ]
      }
      projects: {
        Row: { id: number; team_id: string; name: string; created_at: string }
        Insert: { id?: never; team_id: string; name: string; created_at?: string }
        Update: { id?: never; team_id?: string; name?: string; created_at?: string }
        Relationships: [
          { foreignKeyName: 'projects_team_id_fkey'; columns: ['team_id']; isOneToOne: false; referencedRelation: 'teams'; referencedColumns: ['id'] },
        ]
      }
    }
    Views: {
      todo_stats: {
        Row: { user_id: string | null; total: number | null; done: number | null }
        Relationships: []
      }
    }
    Functions: {
      toggle_todo: {
        Args: { todo_id: number }
        Returns: { id: number; user_id: string; title: string; is_done: boolean; created_at: string }
      }
    }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}
