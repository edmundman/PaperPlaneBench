#!/bin/zsh
# Run every model on the seven flight tracks and both launcher tasks. Paid API calls.
# Rerun with the same name to resume: finished sessions are skipped, failed ones are retried.
#   zsh bench/run-study.sh <study-name> <repeats> <provider:model> ...
cd "${0:A:h}/.."
study=$1 repeats=$2; shift 2
out=runs/$study
mkdir -p $out/logs $out/launcher
tracks() {
  nice -n 10 node --env-file=.env bench/run-paper-matrix.mjs --provider $1 --model $2 --repeats $repeats --tracks all \
    --group $study-$2 --out $out/tracks >> $out/logs/$2.tracks.log 2>&1
}
launcher() {
  for task in dart design; do for seed in {1..$repeats}; do
    done_mark=$out/launcher/$2/$task-$seed
    [[ -n $(ls $done_mark 2>/dev/null) ]] && continue
    nice -n 10 node --env-file=.env bench/launcher-eval.mjs --task $task --provider $1 --model $2 --seed $seed \
      --out $done_mark >> $out/logs/$2.launcher.log 2>&1
  done; done
}
for m in "$@"; do
  tracks ${m%%:*} ${m#*:} &
  launcher ${m%%:*} ${m#*:} &
done
wait
echo "Track sessions: $(ls $out/tracks | wc -l), launcher sessions: $(ls -d $out/launcher/*/*/*.json | wc -l)"
grep -h "Incomplete\|Error" $out/logs/*.log | cut -c1-250 | tail -20
