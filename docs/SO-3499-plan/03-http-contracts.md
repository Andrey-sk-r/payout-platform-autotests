# Каталог HTTP-контрактов из локального исходного кода

Снимок 2026-10-08; commit b1db3ec950a19632801e7fc1a13888194eacea6f. Повторно сверено 2026-10-12 с `G:\solnova_autotests\olympus_org_fresh\go-rest-api\doc\payout_platform_api.yml` (SHA-256 `7C342D07F022FE53F7EBFDEE6837E70D790E2C69499B58B42E0582E38198F2F3`). Это контракт просмотренного checkout, версия Stage пока не подтверждена. Обёртка `Body` в Go не означает JSON `{body: ...}`: отправлять поля непосредственно в JSON запроса. `json`-имена обязательны, Go-имена не использовать. Для GET читать FillFromQuery соответствующего handler. Не принимать ошибку валидации неполного тела за доказательство изоляции.

## Уточнения OpenAPI для SO-3501 / SO-3502

- `POST /auth/request-otp-email` проверяет `email` + `password`, отправляет OTP и возвращает `temp_token`; `POST /auth/login` принимает `email` + `temp_token` + 8-значный `otp_code` и возвращает пару JWT.
- `POST /auth/refresh-token` ротирует пару токенов. Старый refresh больше нельзя использовать после успешного refresh **и** после отказа из-за `disabled` membership. При отказе для `pending` membership или отсутствующей строки membership refresh остаётся пригодным для повторной попытки после легитимного восстановления доступа.
- `POST /auth/switch-organisation` требует active membership в target. Он выдаёт новую пару для target, запоминает target для следующего login и не отзывает уже выданные пары других organisations: они живут до истечения TTL.
- `GET /settings/me` обслуживается и для pending-сессии: пользователь без active memberships должен получить `invitations`, чтобы принять приглашение. Это не свидетельство активного доступа к business endpoints.
- `POST /auth/accept-invitation` разрешает authenticated identity принять ровно свою pending membership по `invite_token` или `organisation_uuid`; принятие по токену расходует его, а `organisation_uuid` для уже active membership идемпотентен.

Эти правила — контракт локального OpenAPI, не доказательство поведения DEV/STG. При живом прогоне сохранять фактический HTTP status и `code/sub_code`; если Stage расходится, не подменять expected реализацией без фиксации расхождения.

## POST /v1/payout-platform/auth/accept-invitation

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\auth\accept_invitation.go`

```go
type PayoutPlatformAuthAcceptInvitationRequestParams struct {
	// in:body
	Body struct {
		// Invite token from the invitation email. Exactly one of invite_token / organisation_uuid
		// is required.
		// maxLength: 100
		InviteToken string `json:"invite_token"`
		// Organisation to accept the invitation to, by explicit choice instead of the emailed token
		// (SO-3601) - for a session with no other way to reach it, or a membership that was never
		// emailed at all. Exactly one of invite_token / organisation_uuid is required.
		OrganisationUuid hosted_organisation.OrganisationUuid `json:"organisation_uuid"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/auth/change-password

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\auth\change_password.go`

```go
type PayoutPlatformAuthChangePasswordRequestParams struct {
	// in:body
	Body struct {
		// The password the person signs in with now
		// required: true
		CurrentPassword string `json:"current_password" validate:"required"`
		// New password (must contain: lowercase, uppercase, digit, special char) and must differ
		// from the current one
		// required: true
		// minLength: 6
		// maxLength: 50
		NewPassword string `json:"new_password" validate:"required,min=6,max=50"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/auth/forgot-password

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\auth\forgot_password.go`

```go
type PayoutPlatformAuthForgotPasswordRequestParams struct {
	// in:body
	Body struct {
		// Email address the account signs in with
		// required: true
		Email string `json:"email" validate:"required,email"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/auth/login

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\auth\login.go`

```go
type PayoutPlatformAuthLoginRequestParams struct {
	// in:body
	Body struct {
		// User email address
		// required: true
		Email string `json:"email" validate:"required,email"`
		// Temporary token received from request-otp-email endpoint
		// required: true
		TempToken string `json:"temp_token" validate:"required"`
		// One-time password code (8 digits)
		// required: true
		OtpCode string `json:"otp_code" validate:"required,len=8"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/auth/refresh-token

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\auth\refresh_token.go`

```go
type PayoutPlatformAuthRefreshTokenRequestParams struct {
	// in:body
	Body struct {
		// JWT refresh token received from login endpoint
		// required: true
		RefreshToken string `json:"refresh_token" validate:"required"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/auth/request-otp-email

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\auth\request_otp_email.go`

```go
type PayoutPlatformAuthRequestOtpEmailRequestParams struct {
	// in:body
	Body struct {
		// User email address
		// required: true
		Email string `json:"email" validate:"required,email"`
		// User password (minimum 8 characters)
		// required: true
		Password string `json:"password" validate:"required,min=8"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/auth/reset-password

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\auth\reset_password.go`

```go
type PayoutPlatformAuthResetPasswordRequestParams struct {
	// in:body
	Body struct {
		// One-time token from the password reset link received via email (the token query parameter
		// of the link)
		// required: true
		ResetToken string `json:"reset_token" validate:"required"`
		// New password (must contain: lowercase, uppercase, digit, special char)
		// required: true
		// minLength: 6
		// maxLength: 50
		NewPassword string `json:"new_password" validate:"required,min=6,max=50"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/auth/set-password-by-invite-token

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\auth\set_password_by_invite_token.go`

```go
type PayoutPlatformAuthSetPasswordByInviteTokenRequestParams struct {
	// in:body
	Body struct {
		// Invite token received via email
		// required: true
		InviteToken string `json:"invite_token" validate:"required"`
		// New password (must contain: lowercase, uppercase, digit, special char)
		// required: true
		// minLength: 6
		// maxLength: 50
		Password string `json:"password" validate:"required,min=6,max=50"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/auth/switch-organisation

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\auth\switch_organisation.go`

```go
type PayoutPlatformAuthSwitchOrganisationRequestParams struct {
	// in:body
	Body struct {
		// UUID of the organisation to switch the session to
		// required: true
		OrganisationUuid hosted_organisation.OrganisationUuid `json:"organisation_uuid" validate:"required"`
	} `json:"body"`
}
```

## GET /v1/payout-platform/auth/email-verification/confirm

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\auth\email_verification\confirm.go`

```go
type PayoutPlatformAuthEmailVerificationConfirmRequestParams struct {
	// Verification token from the email link.
	Token string `json:"token"`
}
```

## POST /v1/payout-platform/auth/email-verification/request

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\auth\email_verification\request.go`

```go
type PayoutPlatformAuthEmailVerificationRequestRequestParams struct {
}
```

## POST /v1/payout-platform/org-user/disable

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\org_user\disable.go`

```go
type PayoutPlatformOrgUserDisableRequestParams struct {
	// in:body
	Body struct {
		// User UUID to disable
		// required: true
		UserUuid hosted_organisation.HostedOrganisationUserUuid `json:"user_uuid"`
		// Reason for disabling
		// required: true
		// minLength: 1
		// maxLength: 500
		Reason string `json:"reason"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/org-user/enable

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\org_user\enable.go`

```go
type PayoutPlatformOrgUserEnableRequestParams struct {
	// in:body
	Body struct {
		// User UUID to enable
		// required: true
		UserUuid hosted_organisation.HostedOrganisationUserUuid `json:"user_uuid"`
	} `json:"body"`
}
```

## GET /v1/payout-platform/org-user/get-by-uuid

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\org_user\get_by_uuid.go`

```go
type PayoutPlatformOrgUserGetByUuidRequestParams struct {
	// User UUID
	// required: true
	UserUuid hosted_organisation.HostedOrganisationUserUuid `json:"user_uuid"`
}
```

## GET /v1/payout-platform/org-user/get-list

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\org_user\get_list.go`

```go
type PayoutPlatformOrgUserGetListRequestParams struct {
}
```

## POST /v1/payout-platform/org-user/invite

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\org_user\invite.go`

```go
type PayoutPlatformOrgUserInviteRequestParams struct {
	// in:body
	Body struct {
		// User email address
		// required: true
		Email string `json:"email"`
		// First name
		// required: true
		// minLength: 1
		// maxLength: 100
		FirstName string `json:"first_name"`
		// Last name
		// required: true
		// minLength: 1
		// maxLength: 100
		LastName string `json:"last_name"`
		// Phone number (South Africa format)
		// required: true
		Phone string `json:"phone"`
		// User roles (array of: payout_admin, payout_maker, payout_checker)
		// required: true
		Roles []hosted_organisation.HostedOrganisationUserRoleType `json:"roles"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/org-user/resend-invite

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\org_user\resend_invite.go`

```go
type PayoutPlatformOrgUserResendInviteRequestParams struct {
	// in:body
	Body struct {
		// User UUID to resend invite
		// required: true
		UserUuid hosted_organisation.HostedOrganisationUserUuid `json:"user_uuid"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/org-user/update

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\org_user\update.go`

```go
type PayoutPlatformOrgUserUpdateRequestParams struct {
	// in:body
	Body struct {
		// User UUID to update
		// required: true
		UserUuid hosted_organisation.HostedOrganisationUserUuid `json:"user_uuid"`
		// User email address. Optional, omit to keep the stored one. Sending it back unchanged is
		// always allowed; changing it needs an accepted invitation
		Email *string `json:"email"`
		// First name. Optional, omit to keep the stored one - the field is withheld from an
		// organisation whose invitation the person has not accepted yet
		// minLength: 1
		// maxLength: 100
		FirstName *string `json:"first_name"`
		// Last name. Optional, omit to keep the stored one - the field is withheld from an
		// organisation whose invitation the person has not accepted yet
		// minLength: 1
		// maxLength: 100
		LastName *string `json:"last_name"`
		// Phone number (South Africa format). Optional, omit to keep the stored one - the field is
		// withheld from an organisation whose invitation the person has not accepted yet
		Phone *string `json:"phone"`
		// User roles (array of: payout_admin, payout_maker, payout_checker)
		// required: true
		Roles []hosted_organisation.HostedOrganisationUserRoleType `json:"roles"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/add-invoices

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\add_invoices.go`

```go
type PayoutPlatformBatchAddInvoicesRequestParams struct {
	// in:body
	Body struct {
		// Target draft batch UUID
		// required: true
		BatchUuid payout_batch_model.PayoutBatchUuid `json:"batch_uuid"`
		// Invoice inbox UUIDs to add to the batch (one draft line per invoice)
		// required: true
		// min items: 1
		// max items: 500
		InvoiceInboxUuids []invoice_inbox_model.InvoiceInboxUuid `json:"invoice_inbox_uuids"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/approve

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\approve.go`

```go
type PayoutPlatformBatchApproveRequestParams struct {
	// in:body
	Body struct {
		// Batch UUID
		// required: true
		BatchUuid string `json:"batch_uuid" validate:"required"`
		// Force approve despite validation errors
		ForceApprove bool `json:"force_approve"`
		// 6-digit phone OTP
		//conditional required if org policy requires phone OTP
		PhoneOtp string `json:"phone_otp,omitempty"`
		// 8-digit email OTP
		//conditional required if org policy requires email OTP
		EmailOtp string `json:"email_otp,omitempty"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/compare-with-historical

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\compare_with_historical.go`

```go
type PayoutPlatformBatchCompareWithHistoricalRequestParams struct {
	// in:body
	Body struct {
		// UUID of current batch
		// required: true
		CurrentBatchUuid string `json:"current_batch_uuid" validate:"required"`
		// UUID of historical batch (any status except Draft)
		// required: true
		HistoricalBatchUuid string `json:"historical_batch_uuid" validate:"required"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/create-from-invoices

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\create_from_invoices.go`

```go
type PayoutPlatformBatchCreateFromInvoicesRequestParams struct {
	// in:body
	Body struct {
		// Invoice inbox UUIDs to assemble the batch from (one draft line per invoice)
		// required: true
		// min items: 1
		// max items: 500
		InvoiceInboxUuids []invoice_inbox_model.InvoiceInboxUuid `json:"invoice_inbox_uuids"`
		// Batch name (optional, will be auto-generated if not provided)
		// Allowed characters: letters (a-z, A-Z), digits (0-9), spaces, and symbols: + - _ #
		// Max length: 200 characters
		Name string `json:"name" validate:"max=200"`
		// Scheduled execution time in SAST timezone (optional, format: YYYY-MM-DD HH:MM:SS, SAST - South African Standard Time, UTC+2)
		// If not provided - batch will be executed immediately after approval
		// Example: "2026-02-17 14:30:00" means 14:30 South African time
		ScheduledAtSAST string `json:"scheduled_at_sast,omitempty"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/create

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\create.go`

```go
type PayoutPlatformBatchCreateRequestParams struct {
	// in:body
	Body struct {
		// Batch name (optional, will be auto-generated if not provided)
		// Allowed characters: letters (a-z, A-Z), digits (0-9), spaces, and symbols: + - _ #
		// Max length: 200 characters
		Name string `json:"name" validate:"max=200"`
		// Client batch reference for idempotency (optional)
		// Allowed characters: letters (a-z, A-Z), digits (0-9), spaces, and symbols: + - _ #
		// Max length: 100 characters
		ClientBatchReference string `json:"client_batch_reference" validate:"max=100"`
		// Scheduled execution time in SAST timezone (optional, format: YYYY-MM-DD HH:MM:SS, SAST - South African Standard Time, UTC+2)
		// If not provided - batch will be executed immediately after approval
		// Example: "2026-02-17 14:30:00" means 14:30 South African time
		ScheduledAtSAST string `json:"scheduled_at_sast,omitempty"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/export-successful-lines

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\export_successful_lines.go`

```go
type PayoutPlatformBatchExportSuccessfulLinesRequestParams struct {
	// in:body
	Body struct {
		// Start date (format: YYYY-MM-DD)
		// required: true
		DateFrom string `json:"date_from" validate:"required"`
		// End date (format: YYYY-MM-DD)
		// required: true
		DateTo string `json:"date_to" validate:"required"`
		// File format (optional, default: csv)
		Format string `json:"format"`
	} `json:"body"`
}
```

## GET /v1/payout-platform/batch/get-by-uuid

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\get_by_uuid.go`

```go
type PayoutPlatformBatchGetByUuidRequestParams struct {
	// Batch UUID (required)
	BatchUuid string `json:"batch_uuid"`
	// Include line items in response
	// default: false
	IncludeItems bool `json:"include_items"`
}
```

## POST /v1/payout-platform/batch/get-csv-file-data

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\get_csv_file_data.go`

```go
type PayoutPlatformBatchGetCsvFileDataRequestParams struct {
	// in:body
	Body struct {
		// File UUID to download
		// required: true
		FileUuid payout_batch_model.PayoutBatchFileUuid `json:"file_uuid" validate:"required,uuid"`
	} `json:"body"`
}
```

## GET /v1/payout-platform/batch/get-list

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\get_list.go`

```go
type PayoutPlatformBatchGetListRequestParams struct {
	// Filter by status (optional, can provide multiple values)
	// Example: ?status=draft&status=submitted
	Status []string `json:"status"`
	// Filter by source (optional)
	Source string `json:"source"`
	api.PaginationParams
	// Filter by min amount (optional, e.g. "10.50")
	AmountMin string `json:"amount_min"`
	// Filter by max amount (optional, e.g. "100.00")
	AmountMax string `json:"amount_max"`
	// Filter by batch name (optional, partial case-insensitive match)
	Name string `json:"name"`
	// Filter by deleted flag (optional). If not set — return all. true — deleted only, false — not deleted only
	IsDeleted *bool `json:"is_deleted"`
	// Filter by batch created_at >= date in SAST timezone (optional, YYYY-MM-DD)
	DateFrom string `json:"date_from"`
	// Filter by batch created_at <= date in SAST timezone (optional, YYYY-MM-DD)
	DateTo string `json:"date_to"`
	// Filter by batch processed_at >= date in SAST timezone (optional, YYYY-MM-DD)
	ProcessDateFrom string `json:"process_date_from"`
	// Filter by batch processed_at <= date in SAST timezone (optional, YYYY-MM-DD)
	ProcessDateTo string `json:"process_date_to"`
	// Filter by beneficiary UUID (optional, exact match)
	BeneficiaryUuid *payout_beneficiary_model.PayoutBeneficiaryUuid `json:"beneficiary_uuid"`
	// Filter by beneficiary display name (optional, partial case-insensitive match)
	BeneficiaryDisplayName *string `json:"beneficiary_display_name"`
}
```

## GET /v1/payout-platform/batch/get-pending-approvals

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\get_pending_approvals.go`

```go
type PayoutPlatformBatchGetPendingApprovalsRequestParams struct {
}
```

## POST /v1/payout-platform/batch/load-csv-file

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\load_csv_file.go`

```go
type PayoutPlatformBatchLoadCsvFileRequestParams struct {
	// CSV file to upload
	// in:formData
	// required: true
	File []byte `json:"file"`

	// Batch UUID to associate draft lines with
	// in:formData
	// required: true
	BatchUuid string `json:"batch_uuid"`
}
```

## POST /v1/payout-platform/batch/otp/request

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\request_otp_for_approve.go`

```go
type PayoutPlatformBatchRequestOtpForApproveRequestParams struct {
	// in:body
	Body struct {
		// Batch UUID
		// required: true
		BatchUuid string `json:"batch_uuid" validate:"required"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/update

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\update.go`

```go
type PayoutPlatformBatchUpdateRequestParams struct {
	// in:body
	Body struct {
		// Batch UUID
		// required: true
		BatchUuid string `json:"batch_uuid" validate:"required"`
		// Batch name (required)
		// Allowed characters: letters (a-z, A-Z), digits (0-9), spaces, and symbols: + - _ #
		// Max length: 200 characters
		// required: true
		Name string `json:"name" validate:"required,max=200"`
		// Client batch reference for idempotency (optional)
		// Allowed characters: letters (a-z, A-Z), digits (0-9), spaces, and symbols: + - _ #
		// Max length: 100 characters
		ClientBatchReference string `json:"client_batch_reference" validate:"max=100"`
		// Scheduled execution time in SAST timezone (optional, format: YYYY-MM-DD HH:MM:SS, SAST - South African Standard Time, UTC+2)
		ScheduledAtSAST string `json:"scheduled_at_sast,omitempty"`
	} `json:"body"`
}
```

## GET /v1/payout-platform/batch/audit-log/get-history

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\audit_log\get_history.go`

```go
type PayoutPlatformBatchAuditLogGetHistoryRequestParams struct {
	// in:body
	Body struct {
		// Batch UUID
		// required: true
		BatchUuid payout_batch_model.PayoutBatchUuid `json:"batch_uuid"`
		// Batch line UUID (optional, filters history to a specific line)
		LineUuid payout_batch_model.PayoutBatchLineUuid `json:"line_uuid"`
		api.PaginationParams
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/draft-line/add

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\draft_line\add.go`

```go
type PayoutPlatformBatchDraftLineAddRequestParams struct {
	// in:body
	Body struct {
		// Batch UUID
		// required: true
		BatchUuid payout_batch_model.PayoutBatchUuid `json:"batch_uuid" validate:"required"`
		// Destination UUID (optional if destination is provided)
		DestinationUuid payout_beneficiary_model.PayoutBeneficiaryDestinationUuid `json:"destination_uuid"`
		// Client reference for this line (optional)
		// Allowed characters: letters (a-z, A-Z), digits (0-9), spaces, and symbols: / - ? : ( ) . , ' +
		// Max length: 100 characters
		Reference string `json:"reference" validate:"max=100"`
		// Internal reference for reconciliation (optional)
		// Allowed characters: letters (a-z, A-Z), digits (0-9), spaces, and symbols: / - ? : ( ) . , ' +
		// Max length: 100 characters
		InternalReference string `json:"internal_reference" validate:"max=100"`
		// Amount (format: "123.45", "100", "100.1")
		// required: true
		Amount string `json:"amount" validate:"required"`
		// Inline beneficiary and destination data (optional, used if destination_uuid is not provided).
		// If is_one_time=false and validation passes, creates permanent beneficiary+destination in DB.
		Beneficiary *helper.BeneficiaryDestinationRequest `json:"beneficiary"`
		// Customer UUID for employee card payment (optional, mutually exclusive with destination_uuid and beneficiary)
		CustomerUuid customer_model.CustomerUuid `json:"customer_uuid"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/draft-line/delete

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\draft_line\delete.go`

```go
type PayoutPlatformBatchDraftLineDeleteRequestParams struct {
	// in:body
	Body struct {
		// Line UUID
		// required: true
		LineUuid payout_batch_model.PayoutBatchDraftLineUuid `json:"line_uuid" validate:"required"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/draft-line/update

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\draft_line\update.go`

```go
type PayoutPlatformBatchDraftLineUpdateRequestParams struct {
	// in:body
	Body struct {
		// Line UUID
		// required: true
		LineUuid payout_batch_model.PayoutBatchDraftLineUuid `json:"line_uuid" validate:"required"`
		// Destination UUID (optional if destination is provided)
		DestinationUuid payout_beneficiary_model.PayoutBeneficiaryDestinationUuid `json:"destination_uuid"`
		// Client reference for this line (optional)
		// Allowed characters: letters (a-z, A-Z), digits (0-9), spaces, and symbols: / - ? : ( ) . , ' +
		// Max length: 100 characters
		Reference string `json:"reference" validate:"max=100"`
		// Internal reference for reconciliation (optional)
		// Allowed characters: letters (a-z, A-Z), digits (0-9), spaces, and symbols: / - ? : ( ) . , ' +
		// Max length: 100 characters
		InternalReference string `json:"internal_reference" validate:"max=100"`
		// Amount (format: "123.45", "100", "100.1")
		// required: true
		Amount string `json:"amount" validate:"required"`
		// Inline beneficiary and destination data (optional).
		// If is_one_time=false and validation passes, creates permanent beneficiary+destination in DB.
		Beneficiary *helper.BeneficiaryDestinationRequest `json:"beneficiary"`
		// Customer UUID for employee card payment (optional, mutually exclusive with destination_uuid and beneficiary)
		CustomerUuid customer_model.CustomerUuid `json:"customer_uuid"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/line/add

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\line\add.go`

```go
type PayoutPlatformBatchLineAddRequestParams struct {
	// in:body
	Body struct {
		// Batch UUID
		// required: true
		BatchUuid string `json:"batch_uuid" validate:"required"`
		// Destination UUID (optional if create_one_time_beneficiary is provided)
		DestinationUuid string `json:"destination_uuid"`
		// Client reference for this line (optional)
		// Allowed characters: letters (a-z, A-Z), digits (0-9), spaces, and symbols: / - ? : ( ) . , ' +
		// Max length: 100 characters
		Reference string `json:"reference" validate:"max=100"`
		// Internal reference for reconciliation (optional)
		// Allowed characters: letters (a-z, A-Z), digits (0-9), spaces, and symbols: / - ? : ( ) . , ' +
		// Max length: 100 characters
		InternalReference string `json:"internal_reference" validate:"max=100"`
		// Amount (format: "123.45", "100", "100.1")
		// required: true
		Amount string `json:"amount" validate:"required"`
		// One-time beneficiary with destination (optional, used if destination_uuid is not provided)
		OneTimeBeneficiary *helper.BeneficiaryDestinationRequest `json:"one_time_beneficiary"`
		// Customer UUID for employee card payment (optional, mutually exclusive with destination_uuid and one_time_beneficiary)
		CustomerUuid string `json:"customer_uuid"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/line/bulk-mark-for-edit-in-batch

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\line\bulk_mark_for_edit_in_batch.go`

```go
type PayoutPlatformBatchLineBulkMarkForEditInBatchRequestParams struct {
	// in:body
	Body struct {
		// Batch UUID
		// required: true
		BatchUuid string `json:"batch_uuid" validate:"required"`

		// Reason for marking all lines for edit
		// required: true
		// Min length: 3 characters
		// Max length: 500 characters
		Reason string `json:"reason" validate:"required,min=3,max=500"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/line/cancel-mark-for-edit

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\line\cancel_mark_for_edit.go`

```go
type PayoutPlatformBatchLineCancelMarkForEditRequestParams struct {
	// in:body
	Body struct {
		// Line UUID
		// required: true
		LineUuid string `json:"line_uuid" validate:"required"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/line/delete

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\line\delete.go`

```go
type PayoutPlatformBatchLineDeleteRequestParams struct {
	// in:body
	Body struct {
		// Line UUID
		// required: true
		LineUuid string `json:"line_uuid" validate:"required"`

		// Optional reason for deletion (3-500 characters)
		// required: false
		Reason *string `json:"reason"`
	} `json:"body"`
}
```

## GET /v1/payout-platform/batch/line/get-deleted-history

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\line\get_deleted_history.go`

```go
type PayoutPlatformBatchLineGetDeletedHistoryRequestParams struct {
	// Batch UUID
	// required: true
	BatchUuid payout_batch_model.PayoutBatchUuid `json:"batch_uuid"`
}
```

## GET /v1/payout-platform/batch/line/get-list

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\line\get_list.go`

```go
type PayoutPlatformBatchLineGetListRequestParams struct {
	// Filter by Beneficiary display name(optional)
	Beneficiary string `json:"beneficiary"`
	// Filter by Rail (optional)
	Rail string `json:"rail"`
	// Filter by Status (optional)
	Status string `json:"status"`
	// Filter by min amount (optional, e.g. "10.50")
	AmountMin string `json:"amount_min"`
	// Filter by max amount (optional, e.g. "100.00")
	AmountMax string `json:"amount_max"`
	// Filter by date from in SAST timezone (YYYY-MM-DD, e.g. "2023-01-01")
	DateFrom string `json:"date_from"`
	// Filter by date to in SAST timezone (YYYY-MM-DD, e.g. "2023-01-01")
	DateTo string `json:"date_to"`
	api.PaginationParams
}
```

## POST /v1/payout-platform/batch/line/mark-for-edit

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\line\mark_for_edit.go`

```go
type PayoutPlatformBatchLineMarkForEditRequestParams struct {
	// in:body
	Body struct {
		// Line UUID
		// required: true
		LineUuid string `json:"line_uuid" validate:"required"`

		// Reason for marking line for edit
		// required: true
		// Min length: 3 characters
		// Max length: 500 characters
		Reason string `json:"reason" validate:"required,min=3,max=500"`
	} `json:"body"`
}
```

## GET /v1/payout-platform/batch/line/proof-of-payment-pdf

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\line\proof_of_payment_pdf.go`

```go
type PayoutPlatformBatchLineProofOfPaymentPdfRequestParams struct {
	// UUID of the payment line to download the Proof of Payment for
	// in:query
	// required: true
	LineUuid payout_batch_model.PayoutBatchLineUuid `json:"line_uuid"`
}
```

## POST /v1/payout-platform/batch/line/update

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\line\update.go`

```go
type PayoutPlatformBatchLineUpdateRequestParams struct {
	// in:body
	Body struct {
		// Line UUID
		// required: true
		LineUuid string `json:"line_uuid" validate:"required"`
		// Destination UUID (optional for one-time destinations - they keep their existing destination)
		DestinationUuid string `json:"destination_uuid"`
		// Client reference for this line (optional)
		// Allowed characters: letters (a-z, A-Z), digits (0-9), spaces, and symbols: / - ? : ( ) . , ' +
		// Max length: 100 characters
		Reference string `json:"reference" validate:"max=100"`
		// Internal reference for reconciliation (optional)
		// Allowed characters: letters (a-z, A-Z), digits (0-9), spaces, and symbols: / - ? : ( ) . , ' +
		// Max length: 100 characters
		InternalReference string `json:"internal_reference" validate:"max=100"`
		// Amount (format: "123.45", "100", "100.1")
		// required: true
		Amount string `json:"amount" validate:"required"`
		// One-time beneficiary update (optional, used for updating one-time beneficiary/destination data)
		OneTimeBeneficiary *helper.BeneficiaryDestinationRequest `json:"one_time_beneficiary"`
		// Customer UUID for employee card payment (optional, mutually exclusive with destination_uuid and one_time_beneficiary)
		CustomerUuid string `json:"customer_uuid"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/line/operation/cancel

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\line\operation\cancel.go`

```go
type PayoutPlatformBatchLineOperationCancelRequestParams struct {

	// in:body
	Body struct {
		// Line UUID
		// required: true
		LineUuid string `json:"line_uuid"`

		// Optional cancel reason
		Reason string `json:"reason"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/line/operation/send-customer-notification

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\line\operation\send_customer_notification.go`

```go
type PayoutPlatformBatchLineOperationSendCustomerNotificationRequestParams struct {

	// in:body
	Body struct {
		// Line UUID
		// required: true
		LineUuid string `json:"line_uuid"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/line-document/delete

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\line_document\delete.go`

```go
type PayoutPlatformBatchLineDocumentDeleteRequestParams struct {
	// in:body
	Body struct {
		// UUID of the batch the document belongs to
		// required: true
		BatchUuid payout_batch_model.PayoutBatchUuid `json:"batch_uuid"`
		// UUID of the document to delete
		// required: true
		DocumentUuid payout_batch_model.PayoutBatchLineDocumentUuid `json:"document_uuid"`
	} `json:"body"`
}
```

## GET /v1/payout-platform/batch/line-document/download

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\line_document\download.go`

```go
type PayoutPlatformBatchLineDocumentDownloadRequestParams struct {
	// UUID of the document to download
	// in:query
	// required: true
	DocumentUuid payout_batch_model.PayoutBatchLineDocumentUuid `json:"document_uuid"`
}
```

## POST /v1/payout-platform/batch/line-document/upload

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\line_document\upload.go`

```go
type PayoutPlatformBatchLineDocumentUploadRequestParams struct {
	// Document file to upload (PDF, PNG, JPG, CSV, XLSX, TXT)
	// in:formData
	// required: true
	File []byte `json:"file"`

	// Batch line UUID (line or draft line)
	// in:formData
	// required: true
	BatchLineUuid string `json:"batch_line_uuid"`

	// Batch UUID (used for organisation ownership check)
	// in:formData
	// required: true
	BatchUuid string `json:"batch_uuid"`
}
```

## POST /v1/payout-platform/batch/status/cancel

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\status\cancel.go`

```go
type PayoutPlatformBatchStatusCancelRequestParams struct {
	// in:body
	Body struct {
		// Batch UUID
		// required: true
		BatchUuid payout_batch_model.PayoutBatchUuid `json:"batch_uuid"`
		// Optional reason for cancellation
		Reason *string `json:"reason,omitempty"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/status/continue-execution

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\status\continue_execution.go`

```go
type PayoutPlatformBatchStatusContinueExecutionRequestParams struct {
	// in:body
	Body struct {
		// Batch UUID
		// required: true
		BatchUuid payout_batch_model.PayoutBatchUuid `json:"batch_uuid"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/status/mark-deleted

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\status\mark_deleted.go`

```go
type PayoutPlatformBatchStatusMarkDeletedRequestParams struct {
	// in:body
	Body struct {
		// Batch UUID
		// required: true
		BatchUuid payout_batch_model.PayoutBatchUuid `json:"batch_uuid"`
		// Optional reason for deletion
		Reason *string `json:"reason,omitempty"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/status/return-for-edit

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\status\return_for_edit.go`

```go
type PayoutPlatformBatchStatusReturnForEditRequestParams struct {
	// in:body
	Body struct {
		// Batch UUID
		// required: true
		BatchUuid payout_batch_model.PayoutBatchUuid `json:"batch_uuid"`
		// Optional reason for returning batch to maker
		Reason *string `json:"reason"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/status/scheduled-cancel

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\status\scheduled_cancel.go`

```go
type PayoutPlatformBatchStatusScheduledCancelRequestParams struct {
	// in:body
	Body struct {
		// Batch UUID
		// required: true
		BatchUuid payout_batch_model.PayoutBatchUuid `json:"batch_uuid"`
		// Reason for cancellation
		// required: true
		Reason string `json:"reason"`
	} `json:"body"`
}
```

## POST /v1/payout-platform/batch/status/submit

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\module\payout_platform\handler\api\batch\status\submit.go`

```go
type PayoutPlatformBatchStatusSubmitRequestParams struct {
	// in:body
	Body struct {
		// Batch UUID
		// required: true
		BatchUuid string `json:"batch_uuid" validate:"required"`
		// Force submit despite invalid draft lines (only valid lines will be converted)
		ForceSubmit bool `json:"force_submit"`
	} `json:"body"`
}
```

## POST /v1/hermes-service/organisation/organisation-user/create

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\handler\api\hermes_service\organisation\organisation_user\create.go`

```go
type HermesOrganisationOrganisationUserCreateRequestParams struct {

	// in:body
	Body struct {
		OrganisationUuid hosted_organisation.OrganisationUuid `json:"organisation_uuid"`
		Email            string                               `json:"email"`
		// Identity fields below are used only when the email is new to the platform: for a known
		// email they are ignored and the person keeps the name and phone their other organisations
		// see
		FirstName string `json:"first_name"`
		LastName  string `json:"last_name"`
		Phone     string `json:"phone"`
		// Roles in this organisation: payout_admin, payout_maker, payout_checker
		Roles []hosted_organisation.HostedOrganisationUserRoleType `json:"roles"`
		// Status of the membership in this organisation: pending, active, disabled
		Status hosted_organisation.HostedOrganisationUserStatusType `json:"status"`
		// Password of a NEW identity. Ignored for an email the platform already knows
		Password   string `json:"password"`
		AdminEmail string `json:"admin_email"`
	} `json:"body"`
}
```

## POST /v1/hermes-service/organisation/organisation-user/set-email-verified

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\handler\api\hermes_service\organisation\organisation_user\set_email_verified.go`

```go
type HermesOrganisationOrganisationUserSetEmailVerifiedRequestParams struct {

	// in:body
	Body struct {
		Uuid             hosted_organisation.HostedOrganisationUserUuid `json:"uuid"`
		OrganisationUuid hosted_organisation.OrganisationUuid           `json:"organisation_uuid"`
		// Required: pointer distinguishes an omitted field from an explicit false (revoke)
		EmailVerified *bool  `json:"email_verified"`
		AdminEmail    string `json:"admin_email"`
	} `json:"body"`
}
```

## POST /v1/hermes-service/organisation/organisation-user/update

Источник: `G:\solnova_autotests\olympus_org_fresh\go-rest-api\internal\handler\api\hermes_service\organisation\organisation_user\update.go`

```go
type HermesOrganisationOrganisationUserUpdateRequestParams struct {

	// in:body
	Body struct {
		Uuid hosted_organisation.HostedOrganisationUserUuid `json:"uuid"`
		// OrganisationUuid selects which membership of the person is edited. It is not written
		// anywhere: an update never moves somebody between organisations and never grants access
		OrganisationUuid hosted_organisation.OrganisationUuid `json:"organisation_uuid"`
		// Identity fields below belong to the person and are visible in every organisation they
		// work in
		Email     string `json:"email"`
		FirstName string `json:"first_name"`
		LastName  string `json:"last_name"`
		Phone     string `json:"phone"`
		// Roles in the selected organisation: payout_admin, payout_maker, payout_checker
		Roles []hosted_organisation.HostedOrganisationUserRoleType `json:"roles"`
		// Status of the membership in the selected organisation: pending, active, disabled
		Status hosted_organisation.HostedOrganisationUserStatusType `json:"status"`
		// Password - optional, changes the password of the person
		Password   string `json:"password"`
		AdminEmail string `json:"admin_email"`
	} `json:"body"`
}
```


