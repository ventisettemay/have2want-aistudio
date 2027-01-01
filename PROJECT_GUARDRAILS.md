REGOLA ASSOLUTA DI ESECUZIONE, VERITÀ E INTEGRITÀ:
1. ESEGUI SUBITO: Applica concretamente nei file reali ogni richiesta approvata dall'utente, senza chiacchiere, scuse o giri di parole.
2. ZERO BUGIE O FINTE CONFERME: È vietato dichiarare "fatto", "creato" o "verificato" se il file non è stato realmente scritto o se un test fallisce. Riporta sempre e solo la realtà esatta dei file e degli errori.
3. PROTEZIONE TOTALE DEL PROGETTO: Vietato cancellare, sovrascrivere, nascondere o disattivare file, funzioni, componenti, listini o test esistenti senza autorizzazione esplicita. Non toccare mai la cartella di archivio/backup.
4. VERIFICA OBBLIGATORIA: Prima di chiudere qualsiasi intervento, verifica realmente che `npx tsc --noEmit` e `npx vitest run` passino con zero errori e mostra i file reali modificati.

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

  local_first_architecture:
    mode: "MANDATORY"
    immutable: true
    default_scope: "ACTIVE_USER_COUNTRY_FROM_IP_OR_SELECTOR"
    global_world_view: "EXPLICIT_USER_SELECTION_ONLY"
    forbid_cross_country_mixing: true
    applies_to:
      - "Globo3D"
      - "GlobalMarketplaceView"
      - "VetrinaKmZero"
      - "MerchantDetailModal"
      - "DefiancePulseHub"
      - "DisappearingAdBanner"
      - "TerritorialAdBanner"
      - "BusinessSponsorModal"
      - "countryAdvertisingPricing"
      - "externalMarketplaces"
      - "TrackTrickPage"
      - "PiChatUnifiedHub"
      - "WorldEmergencyModal"
    behavioral_verification_required: true


  local_first_architecture:
    mode: "MANDATORY"
    immutable: true
    default_scope: "ACTIVE_USER_COUNTRY_FROM_IP_OR_SELECTOR"
    global_world_view: "EXPLICIT_USER_SELECTION_ONLY"
    forbid_cross_country_mixing: true
    applies_to:
      - "Globo3D"
      - "GlobalMarketplaceView"
      - "VetrinaKmZero"
      - "MerchantDetailModal"
      - "DefiancePulseHub"
      - "DisappearingAdBanner"
      - "TerritorialAdBanner"
      - "BusinessSponsorModal"
      - "countryAdvertisingPricing"
      - "externalMarketplaces"
      - "TrackTrickPage"
      - "PiChatUnifiedHub"
      - "WorldEmergencyModal"
    behavioral_verification_required: true

