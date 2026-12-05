import { fireEvent, render, screen } from '@testing-library/react-native';
import { Share } from 'react-native';

import { fakeSentry } from '../../test-utils/fakeSentry';
import { memoryDocuments } from '../../test-utils/memoryDocuments';
import { crashCopy } from '../copy';
import { CrashRows } from '../CrashRows';
import { readErrorLog, recordError } from '../errorLog';
import { loadCrashReportsEnabled } from '../preference';
import { resetCrashReportingForTests, startCrashReporting } from '../sentry';

jest.mock(
  '../../storage/documents',
  () => jest.requireActual('../../test-utils/memoryDocuments').memoryDocumentsModule,
);

beforeEach(() => {
  jest.clearAllMocks();
  memoryDocuments.reset();
  resetCrashReportingForTests();
  delete process.env.EXPO_PUBLIC_SENTRY_DSN;
});

describe('Send crash reports', () => {
  it('is not offered in a build without Sentry', async () => {
    await render(<CrashRows />);
    expect(screen.queryByRole('switch', { name: crashCopy.reports.title })).toBeNull();
  });

  it('is on by default, names Sentry, and turning it off is saved and stops reporting', async () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://public@o0.ingest.sentry.io/0';
    startCrashReporting();
    await render(<CrashRows />);
    const toggle = screen.getByRole('switch', { name: crashCopy.reports.title });
    expect(toggle.props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByText(/Sentry/)).toBeTruthy();

    await fireEvent.press(toggle);

    expect(loadCrashReportsEnabled()).toBe(false);
    expect(fakeSentry.close).toHaveBeenCalled();
    expect(
      screen.getByRole('switch', { name: crashCopy.reports.title }).props.accessibilityState,
    ).toMatchObject({ checked: false });
  });
});

describe('Error log', () => {
  it('says when there is nothing to share', async () => {
    await render(<CrashRows />);
    expect(screen.getByText(crashCopy.errorLog.empty)).toBeTruthy();
    expect(screen.queryByRole('button', { name: crashCopy.errorLog.share })).toBeNull();
  });

  it('shares the log as text and clears it', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    recordError(new Error('map failed'), { fatal: true, at: 0 });
    await render(<CrashRows />);
    expect(screen.getByText(crashCopy.errorLog.count(1))).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: crashCopy.errorLog.share }));
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('Error: map failed') }),
    );

    await fireEvent.press(screen.getByRole('button', { name: crashCopy.errorLog.clear }));
    expect(readErrorLog()).toEqual([]);
    expect(screen.getByText(crashCopy.errorLog.empty)).toBeTruthy();
  });
});
