# Vyoma live Weilliptic integration

Last verified: 2026-09-01, `us-west1`.

Vyoma's protected path fails closed unless its signed platform operations return
the expected contract result. The runtime retains tokens and commitments, not
the TCrypt recovery key, persist identifier, recovery path, recovered plaintext,
wallet secret, passport number, PAN, or CVC.

## Current contracts

| Capability | Contract |
| --- | --- |
| Auditor | `aaaaaa4rintgvrrdsjkz4funp535bni4k4oiapl4fdkekimmal5zxmmu6y` |
| TCrypt | `aaaaaayu6vicbqephwgh3or7mflnhj44tl3dzyrot32lt5da7fpsyyach4` |
| Vyoma Cerebrum StepAgent | `aaaaaa3kgqxr273qckfuyu25vyuznfeisf7ps44fq5otvrvbjggku23iry` |

The StepAgent deployment finalized at block `1289897`, batch
`e6c9e8747fb770bfe9bf9945aa33bdae05f30663a39c8dd18f1127dcbb827041`.
Its source and WIDL are in `applets/vyoma_recourse_step_agent`.

## Verified lifecycle

The live application test completed the complete recourse path:

1. TCrypt masked and unmasked two selected fields, returned finalized query
   results, and recovered both original values exactly.
2. The Vyoma StepAgent committed the installed-agent release, exact authority,
   challenged action, and operator-case hashes; it persisted at
   `TravelerRemedyAuthority` with status `Pending`.
3. A traveler decision was attached, then `resume` completed at
   `ProviderResolution` with status `Done`.
4. Auditor returned a finalized receipt at block `1301892`.
5. Rewriting the operator-held record changed its hash and produced the stored
   receipt verdict `Mismatch`.

The StepAgent mutation blocks were `1301877`, `1301911`, and `1301929` for
`run`, `attach_context`, and `resume`, respectively.

Run `npm run test:weilliptic-live` against a local instance configured with the
designated wallet to repeat the proof. The script uses only bounded test data and
prints public status and block evidence; it never reads or prints wallet content.
