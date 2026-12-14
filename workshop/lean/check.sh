#!/bin/sh
set -eu
cd "$(dirname "$0")"
# Exercise the compiled Linux checker, including its actual serialization.
check() {
  output=$(../.lean/depth "$1" 120 '{"parcel":"3787033","name":"Rear A","revision":0,"ruleVersion":"demo-v1"}')
  test "$output" = "$2 $1 120 "'{"parcel":"3787033","name":"Rear A","revision":0,"ruleVersion":"demo-v1"}'
}
check 120 PASS
check 121 CONFLICT
if ../.lean/depth 0 120 '{}' || ../.lean/depth 120.5 120 '{}'; then exit 1; fi
echo 'Lean exact fit, one inch over, invalid depth and identity echo passed'
