
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_bootstrap_first_manager":
{ Args: { "p_display_name": string,"p_user_id": string }; Returns: string
                           },
"admin_bootstrap_status":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"admin_find_user_by_email":
{ Args: { "p_email": string }; Returns: string
                           },
"admin_storage_cleanup_claim":
{ Args: { "p_limit"?: number,"p_run_id": string }; Returns: Json
                           },
"admin_storage_cleanup_finish":
{ Args: { "p_run_id": string }; Returns: Json
                           },
"admin_storage_cleanup_items":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_run_id": string }; Returns: {
              "attempts": number,"bucket_id": string,"object_created_at": string,"object_path": string,"reason": string,"size_bytes": number,"status": string
            }[]
                           },
"admin_storage_cleanup_plan":
{ Args: { "p_grace_hours"?: number }; Returns: Json
                           },
"admin_storage_cleanup_report":
{ Args: { "p_bucket_id": string,"p_error"?: string,"p_object_paths": (string)[],"p_run_id": string }; Returns: {
              "object_path": string,"status": string
            }[]
                           },
"admin_storage_cleanup_retry":
{ Args: { "p_run_id": string }; Returns: number
                           },
"adoption_confirm":
{ Args: { "p_animal_id": string,"p_payload": Json,"p_request_key": string,"p_request_version": number }; Returns: string
                           },
"adoption_list":
{ Args: { "p_animal_id"?: string,"p_limit"?: number,"p_offset"?: number }; Returns: {
              "adopter_contact": string,"adopter_name": string,"animal_id": string,"animal_name": string,"confirmed_by_name": string,"created_at": string,"created_by_name": string,"effective_on": string,"from_request": boolean,"id": string,"request_id": string,"source_approval_id": string,"status": string,"total_count": number
            }[]
                           },
"adoption_request_list":
{ Args: { "p_animal_id"?: string,"p_limit"?: number,"p_offset"?: number,"p_status"?: string }; Returns: {
              "animal_id": string,"animal_name": string,"contact_name": string,"created_at": string,"decision_reason": string,"email": string,"id": string,"message": string,"phone": string,"reviewed_at": string,"reviewed_by_name": string,"status": string,"total_count": number,"version": number
            }[]
                           },
"adoption_request_transition":
{ Args: { "p_expected_version": number,"p_reason"?: string,"p_request_id": string,"p_status": string }; Returns: number
                           },
"animal_confirm_death":
{ Args: { "p_animal_id": string,"p_payload": Json,"p_request_key": string }; Returns: string
                           },
"animal_create":
{ Args: { "p_age_precision"?: string,"p_care_mode"?: string,"p_coat"?: string,"p_estimated_birth_date"?: string,"p_health_condition"?: string,"p_intake_date"?: string,"p_internal_notes"?: string,"p_location_notes"?: string,"p_name": string,"p_sex"?: string,"p_species": string }; Returns: string
                           },
"animal_get":
{ Args: { "p_animal_id": string }; Returns: {
              "adoption_available": boolean,"age_precision": string,"archived_at": string,"care_mode": string,"care_status": string,"coat": string,"created_at": string,"created_by_name": string,"estimated_birth_date": string,"health_condition": string,"id": string,"intake_date": string,"internal_notes": string,"location_notes": string,"name": string,"publication_suspended": boolean,"sex": string,"species": string,"updated_at": string,"updated_by_name": string,"version": number
            }[]
                           },
"animal_history_list":
{ Args: { "p_animal_id": string }; Returns: {
              "after_state": Json,"author_name": string,"before_state": Json,"created_at": string,"effective_on": string,"event_type": string,"id": string,"reason": string
            }[]
                           },
"animal_lift_suspension":
{ Args: { "p_animal_id": string,"p_expected_version": number,"p_reason": string }; Returns: number
                           },
"animal_list":
{ Args: { "p_archived"?: string,"p_care_status"?: string,"p_limit"?: number,"p_offset"?: number,"p_search"?: string,"p_species"?: string }; Returns: {
              "adoption_available": boolean,"archived": boolean,"care_mode": string,"care_status": string,"health_condition": string,"id": string,"intake_date": string,"name": string,"publication_suspended": boolean,"sex": string,"species": string,"total_count": number,"updated_at": string
            }[]
                           },
"animal_photo_access":
{ Args: { "p_photo_id": string }; Returns: {
              "mime_type": string,"object_path": string
            }[]
                           },
"animal_photo_check":
{ Args: { "p_animal_id": string }; Returns: boolean
                           },
"animal_photo_list":
{ Args: { "p_animal_id": string }; Returns: {
              "author_name": string,"created_at": string,"height": number,"id": string,"mime_type": string,"object_path": string,"size_bytes": number,"width": number
            }[]
                           },
"animal_photo_register":
{ Args: { "p_animal_id": string,"p_height": number,"p_mime_type": string,"p_object_path": string,"p_size_bytes": number,"p_width": number }; Returns: string
                           },
"animal_photo_retire":
{ Args: { "p_photo_id": string,"p_reason": string }; Returns: {
              "already_retired": boolean,"object_path": string
            }[]
                           },
"animal_set_archived":
{ Args: { "p_animal_id": string,"p_archived": boolean,"p_expected_version": number,"p_reason": string }; Returns: number
                           },
"animal_update":
{ Args: { "p_age_precision": string,"p_animal_id": string,"p_care_mode": string,"p_coat": string,"p_estimated_birth_date": string,"p_expected_version": number,"p_health_condition": string,"p_intake_date": string,"p_internal_notes": string,"p_location_notes": string,"p_name": string,"p_reason"?: string,"p_sex": string,"p_species": string }; Returns: number
                           },
"approval_cancel":
{ Args: { "p_approval_id": string,"p_reason": string }; Returns: undefined
                           },
"approval_decide":
{ Args: { "p_approval_id": string,"p_approve": boolean,"p_reason"?: string }; Returns: string
                           },
"approval_get":
{ Args: { "p_approval_id": string }; Returns: {
              "animal_id": string,"animal_name": string,"current_state": Json,"decided_at": string,"decided_by_name": string,"decision_reason": string,"expected_versions": Json,"id": string,"operation_type": string,"payload": Json,"result_entity_id": string,"status": string,"submitted_at": string,"submitted_by": string,"submitted_by_name": string
            }[]
                           },
"approval_list":
{ Args: { "p_animal_id"?: string,"p_limit"?: number,"p_offset"?: number,"p_operation_type"?: string,"p_status"?: string }; Returns: {
              "animal_id": string,"animal_name": string,"decided_at": string,"decided_by_name": string,"decision_reason": string,"entry_amount": string,"entry_category_name": string,"entry_estimated_value": string,"entry_kind": string,"id": string,"operation_type": string,"result_entity_id": string,"status": string,"submitted_at": string,"submitted_by": string,"submitted_by_name": string,"total_count": number
            }[]
                           },
"approval_submit":
{ Args: { "p_animal_id": string,"p_expected_version"?: number,"p_operation_type": string,"p_payload": Json,"p_request_key": string }; Returns: string
                           },
"approval_submit_intent":
{ Args: { "p_animal_id": string,"p_expected_version"?: number,"p_operation_type": string,"p_payload": Json,"p_request_key": string }; Returns: {
              "approval_id": string,"replayed": boolean,"status": string
            }[]
                           },
"audit_list":
{ Args: { "p_actor_id"?: string,"p_entity_id"?: string,"p_entity_type"?: string,"p_from"?: string,"p_limit"?: number,"p_offset"?: number,"p_to"?: string }; Returns: {
              "action": string,"actor_id": string,"actor_name": string,"changes": Json,"entity_id": string,"entity_type": string,"id": string,"occurred_at": string,"outcome": string,"reason": string,"total_count": number
            }[]
                           },
"dashboard_attention_animals":
{ Args: { "p_after"?: string,"p_limit"?: number,"p_reason"?: string }; Returns: {
              "animal_id": string,"name": string,"reason": string,"total_count": number
            }[]
                           },
"dashboard_overview":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "adoptions_closed_in_period": number,"adoptions_in_period": number,"animals_available": number,"animals_critical": number,"animals_in_care": number,"animals_in_care_cats": number,"animals_in_care_dogs": number,"animals_published": number,"animals_suspended": number,"approvals_adoption": number,"approvals_death": number,"approvals_financial": number,"approvals_publication": number,"intakes_in_period": number,"period_from": string,"period_to": string,"requests_approved": number,"requests_in_period": number,"requests_in_review": number,"requests_received": number,"showcase_enabled": boolean
            }[]
                           },
"finance_animal_costs":
{ Args: { "p_animal_id": string }; Returns: {
              "entries": number,"expenses": string,"net": string,"reversed": string
            }[]
                           },
"finance_attachment_access":
{ Args: { "p_attachment_id": string }; Returns: {
              "mime_type": string,"object_path": string
            }[]
                           },
"finance_attachment_check":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"finance_attachment_list":
{ Args: { "p_approval_id"?: string,"p_entry_id"?: string }; Returns: {
              "created_at": string,"id": string,"mime_type": string,"size_bytes": number
            }[]
                           },
"finance_attachment_register":
{ Args: { "p_mime_type": string,"p_object_path": string,"p_size_bytes": number }; Returns: string
                           },
"finance_category_create":
{ Args: { "p_kind": string,"p_name": string }; Returns: string
                           },
"finance_category_list":
{ Args: { "p_include_inactive"?: boolean,"p_kind"?: string }; Returns: {
              "active": boolean,"id": string,"in_use": boolean,"kind": string,"name": string,"version": number
            }[]
                           },
"finance_category_update":
{ Args: { "p_active": boolean,"p_category_id": string,"p_expected_version": number,"p_name": string }; Returns: number
                           },
"finance_entry_create":
{ Args: { "p_payload": Json,"p_request_key": string }; Returns: string
                           },
"finance_entry_list":
{ Args: { "p_animal_id"?: string,"p_from"?: string,"p_kind"?: string,"p_limit"?: number,"p_offset"?: number,"p_to"?: string }; Returns: {
              "amount": string,"animal_id": string,"animal_name": string,"attachment_count": number,"category_name": string,"confirmed_at": string,"confirmed_by_name": string,"created_by_name": string,"description": string,"donor_name": string,"effective_on": string,"estimated_value": string,"from_approval": boolean,"id": string,"kind": string,"material_quantity": string,"material_unit": string,"method": string,"reversal_id": string,"reversal_reason": string,"reversed_by_name": string,"reversed_on": string,"total_count": number
            }[]
                           },
"finance_entry_reverse":
{ Args: { "p_effective_on": string,"p_entry_id": string,"p_reason": string,"p_request_key": string }; Returns: string
                           },
"finance_summary":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "balance_until_to": string,"expenses": string,"income": string,"material_active_until_to": number,"material_estimated_active": string,"material_in_period": number,"pending_entries": number,"result": string
            }[]
                           },
"get_my_profile":
{ Args: Record<PropertyKey, never>; Returns: {
              "display_name": string,"id": string,"role": string
            }[]
                           },
"health_event_create":
{ Args: { "p_animal_id": string,"p_description"?: string,"p_details"?: Json,"p_event_type": string,"p_occurred_on": string }; Returns: string
                           },
"health_event_list":
{ Args: { "p_animal_id": string }; Returns: {
              "author_name": string,"can_revise": boolean,"created_at": string,"description": string,"details": Json,"event_type": string,"id": string,"is_current": boolean,"occurred_on": string,"reason": string,"root_id": string,"supersedes_id": string
            }[]
                           },
"health_event_revise":
{ Args: { "p_description": string,"p_details": Json,"p_event_id": string,"p_occurred_on": string,"p_reason": string }; Returns: string
                           },
"institution_identity":
{ Args: Record<PropertyKey, never>; Returns: {
              "has_logo": boolean,"logo_updated_at": string,"name": string,"primary_color": string,"secondary_color": string,"timezone": string
            }[]
                           },
"institution_logo_check":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"institution_logo_remove":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"institution_logo_set":
{ Args: { "p_mime_type": string,"p_object_path": string,"p_size_bytes": number }; Returns: undefined
                           },
"institution_logo_staff":
{ Args: Record<PropertyKey, never>; Returns: {
              "mime_type": string,"object_path": string
            }[]
                           },
"institution_settings_get":
{ Args: Record<PropertyKey, never>; Returns: {
              "description": string,"donation_info": string,"donations_enabled": boolean,"form_enabled": boolean,"general_contacts": Json,"has_logo": boolean,"institution_enabled": boolean,"logo_updated_at": string,"name": string,"portal_enabled": boolean,"primary_color": string,"public_indicators_enabled": boolean,"secondary_color": string,"showcase_enabled": boolean,"social_links": Json,"timezone": string,"transparency_enabled": boolean,"updated_at": string,"updated_by_name": string,"version": number,"whatsapp_enabled": boolean,"whatsapp_number": string
            }[]
                           },
"institution_settings_update":
{ Args: { "p_expected_version": number,"p_settings": Json }; Returns: number
                           },
"portal_animal_get":
{ Args: { "p_publication_id": string }; Returns: {
              "age_group": string,"coat": string,"description": string,"form_available": boolean,"photo_count": number,"public_name": string,"publication_id": string,"sex": string,"species": string,"whatsapp_number": string
            }[]
                           },
"portal_appearance_get":
{ Args: Record<PropertyKey, never>; Returns: {
              "cover_mode": string,"cover_photo_id": string,"cover_publication_id": string,"cover_publication_version": number,"cover_valid": boolean,"focus_y": number,"headline": string,"model": string,"updated_at": string,"updated_by_name": string,"version": number
            }[]
                           },
"portal_appearance_update":
{ Args: { "p_appearance": Json,"p_expected_version": number }; Returns: number
                           },
"portal_asset_rate_hit":
{ Args: { "p_kind": string,"p_origin": string }; Returns: boolean
                           },
"portal_config":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"portal_cover_candidates":
{ Args: Record<PropertyKey, never>; Returns: {
              "photo_id": string,"public_name": string,"publication_id": string,"publication_version": number,"sort_order": number
            }[]
                           },
"portal_cover_path":
{ Args: Record<PropertyKey, never>; Returns: {
              "appearance_version": number,"object_path": string,"publication_id": string,"revision": string
            }[]
                           },
"portal_interest_receive":
{ Args: { "p_contact_name": string,"p_email": string,"p_message": string,"p_notice_version": string,"p_phone": string,"p_publication_id": string,"p_request_key": string }; Returns: Json
                           },
"portal_logo":
{ Args: Record<PropertyKey, never>; Returns: {
              "mime_type": string,"object_path": string
            }[]
                           },
"portal_photo_paths":
{ Args: { "p_all": boolean,"p_publication_ids": (string)[] }; Returns: {
              "object_path": string,"publication_id": string,"revision": string,"sort_order": number
            }[]
                           },
"portal_rate_hit":
{ Args: { "p_origin": string }; Returns: boolean
                           },
"portal_showcase":
{ Args: { "p_age_group"?: string,"p_limit"?: number,"p_offset"?: number,"p_sex"?: string,"p_species"?: string }; Returns: {
              "age_group": string,"coat": string,"photo_count": number,"public_name": string,"publication_id": string,"sex": string,"species": string,"total_count": number
            }[]
                           },
"portal_transparency":
{ Args: { "p_from"?: string,"p_to"?: string }; Returns: Json
                           },
"publication_get":
{ Args: { "p_animal_id": string }; Returns: {
              "adoption_available": boolean,"age_group": string,"animal_version": number,"approved_at": string,"approved_by_name": string,"coat": string,"description": string,"exposable": boolean,"pending_approval_id": string,"pending_death": boolean,"photo_ids": (string)[],"public_name": string,"publication_id": string,"publication_suspended": boolean,"published": boolean,"sex": string,"species": string,"version": number
            }[]
                           },
"publication_set":
{ Args: { "p_animal_id": string,"p_expected_version": number,"p_payload": Json,"p_request_key": string }; Returns: string
                           },
"report_adoptions":
{ Args: { "p_from": string,"p_species"?: string,"p_status"?: string,"p_to": string }; Returns: {
              "adoption_id": string,"animal_id": string,"animal_name": string,"closed_on": string,"effective_on": string,"origin": string,"species": string,"status": string
            }[]
                           },
"report_animal_expenses":
{ Args: { "p_from": string,"p_species"?: string,"p_to": string }; Returns: {
              "animal_id": string,"animal_name": string,"entries": number,"gross": string,"net": string,"reversed": string,"species": string
            }[]
                           },
"report_animals":
{ Args: { "p_include_archived"?: boolean,"p_species"?: string }; Returns: {
              "adopted": number,"archived": number,"available": number,"deceased": number,"in_care": number,"species": string,"total": number
            }[]
                           },
"report_finance_categories":
{ Args: { "p_from": string,"p_kind"?: string,"p_to": string }; Returns: {
              "category_id": string,"category_name": string,"entries": number,"gross": string,"kind": string,"net": string,"reversed": string
            }[]
                           },
"report_material_donations":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "category_name": string,"description": string,"effective_on": string,"entry_id": string,"estimated_value": string,"quantity": string,"reversed_on": string,"unit": string
            }[]
                           },
"team_list":
{ Args: Record<PropertyKey, never>; Returns: {
              "active": boolean,"created_at": string,"display_name": string,"email": string,"id": string,"invite_pending": boolean,"role": string,"version": number
            }[]
                           },
"team_register_member":
{ Args: { "p_display_name": string,"p_role": string,"p_user_id": string }; Returns: string
                           },
"team_set_active":
{ Args: { "p_active": boolean,"p_expected_version": number,"p_reason"?: string,"p_user_id": string }; Returns: number
                           },
"team_update_member":
{ Args: { "p_display_name": string,"p_expected_version": number,"p_role": string,"p_user_id": string }; Returns: number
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
