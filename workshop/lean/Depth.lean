-- The proposition concerns the supplied measurements, not the validity of a zoning rule.
def verdict (depthIn availableIn : Nat) : String :=
  if depthIn ≤ availableIn then "PASS" else "CONFLICT"

theorem pass_implies_fits (depthIn availableIn : Nat)
    (h : verdict depthIn availableIn = "PASS") : depthIn ≤ availableIn := by
  unfold verdict at h
  split at h
  · assumption
  · contradiction

#print axioms pass_implies_fits

-- The last argument is opaque JSON. Echo it verbatim for caller-side identity checks.
def main (args : List String) : IO UInt32 := do
  let [depth, limit, binding] := args | return 2
  let some d := depth.toNat? | return 2
  let some a := limit.toNat? | return 2
  if d == 0 || a == 0 || d > 10000000 || a > 10000000 then return 2
  IO.println s!"{verdict d a} {d} {a} {binding}"
  return 0
