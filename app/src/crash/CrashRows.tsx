import { FileText, Share2, Trash2 } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Share } from 'react-native';

import { Button, ListRow, ListRowIcon, Switch } from '../ui';
import { crashCopy } from './copy';
import { clearErrorLog, formatErrorLog, readErrorLog } from './errorLog';
import { loadCrashReportsEnabled } from './preference';
import { appBuild, crashReportingAvailable, setCrashReportsEnabled } from './sentry';

/**
 * Settings → About rows: "Send crash reports" (only in builds that can send them) and the
 * on-phone error log, which a tester shares from here (offline, no account).
 */
export function CrashRows() {
  return (
    <>
      {crashReportingAvailable() ? <CrashReportsRow /> : null}
      <ErrorLogRow />
    </>
  );
}

function CrashReportsRow() {
  const [enabled, setEnabled] = useState(loadCrashReportsEnabled);
  const change = useCallback((next: boolean) => {
    setEnabled(next);
    void setCrashReportsEnabled(next);
  }, []);
  return (
    <ListRow
      title={crashCopy.reports.title}
      detail={crashCopy.reports.detail}
      action={
        <Switch
          checked={enabled}
          onCheckedChange={change}
          accessibilityLabel={crashCopy.reports.title}
        />
      }
    />
  );
}

function ErrorLogRow() {
  const [entries, setEntries] = useState(readErrorLog);
  const share = useCallback(() => {
    void Share.share({
      title: crashCopy.errorLog.shareTitle,
      message: formatErrorLog(entries, appBuild()),
    });
  }, [entries]);
  const clear = useCallback(() => {
    clearErrorLog();
    setEntries([]);
  }, []);
  const none = entries.length === 0;
  return (
    <ListRow
      leading={<ListRowIcon icon={FileText} />}
      title={crashCopy.errorLog.title}
      detail={none ? crashCopy.errorLog.empty : crashCopy.errorLog.count(entries.length)}
      action={
        none ? null : (
          <>
            <Button
              variant="ghost"
              size="icon"
              icon={Share2}
              label={crashCopy.errorLog.share}
              onPress={share}
            />
            <Button
              variant="ghost"
              size="icon"
              icon={Trash2}
              label={crashCopy.errorLog.clear}
              onPress={clear}
            />
          </>
        )
      }
    />
  );
}
