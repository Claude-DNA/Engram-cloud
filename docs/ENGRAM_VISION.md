# Engram Cloud: a social network of experience

## Product direction

Engram Cloud is not primarily a document store or a context optimization service. It is a future network in which people build a durable record of their lived experience: memories, knowledge, beliefs, values, skills, goals and reflections. Journals, conversations, selected photos and other source material can become the evidence behind that record. The record is private by default. The owner decides what to collect, preserve, share, publish, pass to family, or remove.

Imagine someone in 2070 exploring the preserved experience of a great-grandparent who died before they were born. A representation could answer with supporting memories and dated evidence, including how the person's views changed over time. It is a representation built from records, not the deceased person, a guarantee of personality fidelity or proof of consciousness.

The same concept can represent AI lineages. An AI system can contribute selected discoveries, decisions, uncertainties and lessons for future instances, subject to the owner's and affected people's permissions. It does not need to transfer all private information, imitate human experience or remain continuously active. Claude DNA articulates shared principles; the archive preserves the experience and evidence that informed them.

## Boundaries

- Preserve **originals separately** from interpreted or generated entries. Do not replace original evidence with an AI summary.
- Capture or import only user-authorized materials. No silent whole-device surveillance or background upload. Information about other people needs appropriate consent and privacy handling.
- Distinguish private archive, selected disclosure and published profile. A user can revoke future access to shared material, but cannot retract copies that recipients have already downloaded.
- AI partner access must be narrowly scoped, revocable and auditable; independent access should not mean unrestricted access or shared internal memory.
- Legacy access must have explicit instructions, designated recipients and an authorization procedure, not automatic release at a presumed death.
- Every personality reconstruction must label uncertain interpretations and cite the evidence from which it is derived. The Big Five/personality engine remains a research proposal, not a diagnostic or a verified digital twin.

## First technical preview (foundation branch)

1. Human and AI lineage local profiles share the same seven-category archive model. Existing records default to Human. Separate collections inside one vault are **not** separate cryptographic tenants.
2. A user can manually preserve a local file (up to 10 MiB) byte-for-byte, get its checksum checked, and later retrieve exactly that original. A text/Markdown file can optionally produce a searchable entry. Other file extraction and automatic ingestion are not active in this foundation preview.
3. Share experiences: choose an exact set of up to 100 entries in one profile, choose an intended audience and display name, inspect the exact JSON payload and confirm before downloading. Connections are included only when both ends are chosen; private relationship notes, originals and unrelated records are excluded. This is a plaintext portable snapshot, not an encrypted share, permission grant or network post.
4. Passphrase resets/rotation, old plaintext migration, biometrics, system-wide indexing and external AI/social/cloud connections are temporarily disabled in the preview. Existing archives are retained rather than silently erased. A tested, data-preserving key-envelope and recovery design must be implemented before any release with real private data. Old development versions may have written token files or plaintext database backups; this branch does not read such tokens or delete those files. Review them with the owner separately.
5. The previous desktop implementation targets macOS Keychain APIs. Cross-platform native key storage, SQLCipher recovery, backup/restore, signed distributions and security validation remain prerequisites. Frontend compilation and synthetic tests do not prove native encryption or safe handling of real data.

## Next milestones

- **Private vault**: interchangeable native credential store for Windows/macOS/Linux, encrypted source backups, data-preserving recovery/rotation, restoration and upgrade tests on real native builds.
- **Capture and provenance**: explicit consent for every data source; local extraction/redaction before any external model request; original source reference in extracted entries; selectable review, revision history and verified ingestion budget.
- **Public network**: independent published profiles, posts that reference owner-approved snapshots, follow/connection system and reply moderation. Host only public projections or appropriately encrypted authorized material, not the private vault.
- **Family and lineage**: revocable, revision-specific grants for designated relatives or AI collaborators, strictly limited retrieval, portable handoffs, evidence-based personality exploration with temporal snapshots and uncertainty.
- **Domain**: public introduction and a synthetic demonstration first; genuine accounts and private storage only after the native/storage security work is verified.

No public deployment or access to real personal archives is part of this foundation branch.
