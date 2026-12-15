# Data Processing Addendum (DRAFT, for legal review)

Between [CUSTOMER] ("Controller") and [LEGAL ENTITY NAME] ("Processor"), part of
the agreement for Arceo Prompts.

1. **Roles.** Customer is the controller of personal data in its account; Arceo
   processes it only on Customer's documented instructions (the agreement and
   Customer's use of the product's settings).
2. **Details of processing.**
   - Subject matter: hosting and operating Arceo Prompts.
   - Duration: the term of the agreement plus the deletion period below.
   - Data subjects: Customer's users.
   - Personal data: names, work emails, hashed passwords, roles, IP addresses, an
     audit trail of actions, and any personal data users put in prompts.
   - Special categories: none intended. The product warns users who paste personal
     information into a prompt before they share it.
3. **Confidentiality.** People who access the data are bound to confidentiality.
4. **Security measures (Annex 1).** As at arceoai.app/trust: per-company isolation
   enforced by Postgres row-level security; role-based access; HTTPS/HSTS;
   encryption at rest by the database provider plus field-level encryption of
   sensitive fields with a key held outside the database; bcrypt password hashes;
   rate limits; append-only audit trail; access ends at once when a user is removed.
5. **Subprocessors (Annex 2).** As listed at arceoai.app/subprocessors. Arceo
   gives [30] days' notice of a new subprocessor; Customer may object on
   reasonable grounds.
6. **Assistance.** Arceo helps Customer answer data-subject requests (the product
   lets admins export and delete) and with security reviews and DPIAs.
7. **Incidents.** Arceo notifies Customer of a personal data breach without undue
   delay and within [48/72] hours of confirming it, with the information Customer
   needs to meet its own obligations.
8. **Deletion.** At the end of the agreement, or when an admin deletes the
   company, Arceo deletes Customer data at once; backups expire within [N] days.
   The append-only audit trail is kept for [PERIOD].
9. **Audits.** Arceo answers reasonable security questionnaires and [AUDIT TERMS].
10. **International transfers.** Data is stored in the US. [SCCs / UK addendum if
    applicable].

Signed: [CUSTOMER SIGNATORY] · [ARCEO SIGNATORY], [DATE]
