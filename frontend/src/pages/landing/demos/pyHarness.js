// The visitor's code, then one call. The answer is printed last, as Python
// writes it, so it can be compared with the expected text.
export const harness = (code, args) => `${code}\n\nprint(repr(two_sum(${args})))`;

// Passes both samples and fails the hidden test: when the partner sits at
// index 0, seen.get() returns 0, which Python treats as false.
export const STARTER = `def two_sum(nums, target):
    seen = {}
    for i, n in enumerate(nums):
        if seen.get(target - n):
            return [seen[target - n], i]
        seen[n] = i`;

export const BUG_LINE = 4;
export const FIXED = STARTER.replace("if seen.get(target - n):", "if target - n in seen:");

export const CASES = [
  { args: "[3, 2, 4], 6", want: "[1, 2]" },
  { args: "[1, 5, 9, 3], 8", want: "[1, 3]" },
  { args: "[2, 7, 11, 15], 9", want: "[0, 1]", hidden: true },
  { args: "[4, 3, 3], 6", want: "[1, 2]", hidden: true },
];
