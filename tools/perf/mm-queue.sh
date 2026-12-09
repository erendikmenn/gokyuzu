#!/bin/zsh
# Mac mini side of the test machine (docs/perf/macmini-test-ortami.md): a FIFO queue, one job at a time.
# Installed on the mini as ~/bin/mm-queue (tools/perf/remote_run.sh --install copies it there).
#
#   mm-queue run <id> <command...>   wait for this job's turn (oldest ticket first, then the lock), run it, release
#   mm-queue status                  pending tickets and the job holding the lock
#
# A ticket is ~/queue/pending/<UTC time>-<pid>-<id>; the lock is the directory ~/queue/lock (pid, info). A ticket or
# lock whose process is gone is removed by the next waiter, so a killed job does not block the queue.
set -u
Q=$HOME/queue
mkdir -p $Q/pending
case ${1:-} in
  status)
    echo "pending:"; ls $Q/pending
    if [ -f $Q/lock/info ]; then echo "running:"; cat $Q/lock/info; else echo "running: none"; fi
    exit 0 ;;
  run) shift; id=$1; shift ;;
  *) echo "usage: mm-queue run <id> <command...> | mm-queue status" >&2; exit 2 ;;
esac
ticket=$Q/pending/$(date -u +%Y%m%dT%H%M%S)-$$-$id
echo "$*" > $ticket
trap 'rm -f $ticket' EXIT INT TERM
while :; do
  # drop tickets of dead waiters
  for t in $Q/pending/*(N); do
    p=${${t:t}#*-}; p=${p%%-*}
    kill -0 $p 2>/dev/null || rm -f $t
  done
  # drop a lock whose holder is gone
  if [ -f $Q/lock/pid ] && ! kill -0 $(cat $Q/lock/pid) 2>/dev/null; then rm -rf $Q/lock; fi
  first=$(ls $Q/pending | head -1)
  if [ "$Q/pending/$first" = "$ticket" ] && mkdir $Q/lock 2>/dev/null; then break; fi
  sleep 15
done
echo $$ > $Q/lock/pid
echo "$id since $(date -u +%FT%TZ): $*" > $Q/lock/info
rm -f $ticket
trap 'rm -rf $Q/lock' EXIT INT TERM
"$@"
