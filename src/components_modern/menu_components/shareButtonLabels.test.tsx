import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { faLinkedin } from '@fortawesome/free-brands-svg-icons';
import { faShareAlt } from '@fortawesome/free-solid-svg-icons';
import { ModernMenuModal } from './ModernMenuModal';
import { ModernShareEventModal } from '../miscComponents/ModernShareEventModal';
import ShareButtonsComponent from '../../components/menuComponents/ShareButtonsComponent';
import ShareEventModal from '../../components/miscComponents/ShareEventModal';

const menuProps = {
  isVisible: true,
  onClose: jest.fn(),
  roomName: 's1234567',
  adminPasscode: '87654321',
  islevel: '2',
  eventType: 'conference' as const,
};

describe('share and copy buttons have accessible names', () => {
  test('ModernMenuModal: share row, meeting ID and passcode buttons', () => {
    render(<ModernMenuModal {...menuProps} />);

    for (const name of [
      'Copy meeting link',
      'Share via email',
      'Share on Facebook',
      'Share on Twitter',
      'Share on WhatsApp',
      'Share on Telegram',
      'Copy link',
      'Copy ID',
      'Copy Passcode',
      'Show passcode',
      'Close menu',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole('button', { name: 'Show passcode' }));
    expect(screen.getByRole('button', { name: 'Hide passcode' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('ModernMenuModal: custom shareButtons use label, then tooltip, then "Share"', () => {
    const action = jest.fn();
    render(
      <ModernMenuModal
        {...menuProps}
        shareButtonsComponentProps={{
          shareButtons: [
            { icon: faLinkedin, action, show: true, label: 'Share on LinkedIn', tooltip: 'LinkedIn' },
            { icon: faShareAlt, action, show: true, tooltip: 'Share via app' },
            { icon: faShareAlt, action, show: true },
          ],
        }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Share on LinkedIn' }));
    expect(action).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Share via app' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy meeting link' })).not.toBeInTheDocument();
  });

  test('ShareButtonsComponent: default buttons are named, focusable and keyboard operable', () => {
    render(<ShareButtonsComponent meetingID="s1234567" eventType="conference" />);

    for (const name of [
      'Copy meeting link',
      'Share via email',
      'Share on Facebook',
      'Share on WhatsApp',
      'Share on Telegram',
    ]) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveAttribute('title', name);
      expect(button).toHaveAttribute('tabindex', '0');
    }

    const action = jest.fn();
    const onKeyDown = jest.fn((event: React.KeyboardEvent) => {
      if (event.key === 'Enter') event.preventDefault();
    });
    render(
      <ShareButtonsComponent
        meetingID="s1234567"
        eventType="conference"
        shareButtons={[
          { icon: faLinkedin, action, show: true, label: 'Share on LinkedIn' },
          { icon: faShareAlt, action, show: true, tooltip: 'Share via app', wrapperProps: { onKeyDown } },
        ]}
      />,
    );
    fireEvent.keyDown(screen.getByRole('button', { name: 'Share on LinkedIn' }), { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Share on LinkedIn' }), { key: ' ' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Share on LinkedIn' }), { key: 'a' });
    expect(action).toHaveBeenCalledTimes(2);

    // A wrapper onKeyDown that prevents default still cancels the share action.
    fireEvent.keyDown(screen.getByRole('button', { name: 'Share via app' }), { key: 'Enter' });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenCalledTimes(2);
  });

  test('ModernShareEventModal: share buttons keep stable names', () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(
      <ModernShareEventModal
        isShareEventModalVisible
        onShareEventClose={jest.fn()}
        roomName="s1234567"
        adminPasscode="87654321"
        islevel="2"
        eventType="conference"
      />,
    );

    for (const name of [
      'Copy link',
      'Share via email',
      'Share on Facebook',
      'Share on Twitter',
      'Share on WhatsApp',
      'Share on Telegram',
      'Close share event modal',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  test('ShareEventModal: share buttons are named', () => {
    render(
      <ShareEventModal
        isShareEventModalVisible
        onShareEventClose={jest.fn()}
        roomName="s1234567"
        eventType="conference"
      />,
    );

    expect(screen.getByRole('button', { name: 'Copy meeting link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share via email' })).toBeInTheDocument();
  });
});
