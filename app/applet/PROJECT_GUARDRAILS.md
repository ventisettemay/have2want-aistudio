PROJECT_GUARDRAILS:
  version: "1.0"
  mode: "STRICT"
  enforcement: "MANDATORY"
  authorization:
    scope: "EXPLICIT_USER_REQUEST_ONLY"
    implicit_consent: false
    silence_is_consent: false
    authorization_is_operation_specific: true
  protected_operations:
    delete: { allowed: false, requires_explicit_approval: true }
    remove_component: { allowed: false, requires_explicit_approval: true }
    overwrite_existing_implementation: { allowed: false, requires_explicit_approval: true }
    disable_existing_functionality: { allowed: false, requires_explicit_approval: true }
    restore_legacy_code: { allowed: false, requires_explicit_approval: true }
    import_deprecated_modules: { allowed: false, requires_explicit_approval: true }
    restore_from_backup: { allowed: false, requires_explicit_approval: true }
    duplicate_existing_functionality: { allowed: false, requires_explicit_approval: true }
  mandatory_rules:
    - preserve_existing_files
    - preserve_existing_components
    - preserve_existing_tests
    - preserve_existing_ids
    - preserve_existing_integrations
    - preserve_current_architecture
    - use_current_approved_implementations
    - verify_dependencies_before_changes
    - integrate_every_new_file
    - report_all_modifications
    - report_actual_test_results
  forbidden_actions:
    - unauthorized_deletion
    - unauthorized_restoration
    - unauthorized_replacement
    - unauthorized_refactoring
    - legacy_code_reintroduction
    - silent_component_unmounting
    - silent_functionality_disabling
    - unrequested_architecture_changes
    - incomplete_implementations
  on_protected_operation:
    action: "BLOCK"
    execute: false
    notify_user: true
    request_explicit_approval: true
  on_uncertainty:
    action: "STOP_AFFECTED_OPERATION"
    execute_unverified_change: false
    notify_user: true
  verification:
    typescript: "npx tsc --noEmit"
    tests: "npx vitest run"
    report_only_real_results: true
  final_report:
    required:
      - created_files
      - modified_files
      - integration_locations
      - preserved_functionality
      - executed_tests
      - test_results
      - unresolved_issues
# Ultimo aggiornamento e verifica: 2026-12-30
