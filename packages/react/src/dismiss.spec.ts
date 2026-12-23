// @vitest-environment jsdom
import { type NotificationItem, NotificationsClient } from '@dudousxd/nestjs-notifications-client';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Inbox, type InboxProps } from './components/Inbox';
import { type UseNotificationsResult, useNotifications } from './hooks/use-notifications';

const item = (id: string): NotificationItem => ({
  id,
  type: 'Export',
  notifiableType: 'User',
  notifiableId: '1',
  tenantId: null,
  data: { title: `Export ${id}` },
  readAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

/** A server with two notifications that answers a dismissal with `dismissStatus`. */
function setup(dismissStatus = 201) {
  const rows = [item('a'), item('b')];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return new Response(null, { status: dismissStatus });
    if (url.includes('unread/count')) return Response.json({ count: rows.length });
    return Response.json({
      data: rows,
      meta: { total: rows.length, perPage: 20, currentPage: 1, lastPage: 1, firstPage: 1 },
    });
  });
  const client = new NotificationsClient({ baseUrl: '/', fetch: fetchMock as typeof fetch });
  const posts = () =>
    fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST').map(([url]) => url);
  const counts = () => fetchMock.mock.calls.filter(([url]) => url.includes('unread/count')).length;
  return { client, posts, counts };
}

function Probe({
  client,
  seen,
}: {
  client: NotificationsClient;
  seen: { current?: UseNotificationsResult };
}) {
  seen.current = useNotifications({ client });
  return null;
}

describe('dismiss', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.body.appendChild(document.createElement('div'));
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  const render = (element: ReactElement) => act(async () => root.render(element));

  describe('useNotifications()', () => {
    async function renderHook(client: NotificationsClient) {
      const seen: { current?: UseNotificationsResult } = {};
      await render(createElement(Probe, { client, seen }));
      return () => seen.current as UseNotificationsResult;
    }

    it('drops the notification from the list and persists it', async () => {
      const { client, posts } = setup();
      const hook = await renderHook(client);

      await act(() => hook().dismiss('a'));

      expect(hook().notifications.map((n) => n.id)).toEqual(['b']);
      expect(posts()).toEqual(['/notifications/a/dismiss']);
      expect(hook().error).toBeNull();
    });

    it('puts it back and reports the error when the request fails', async () => {
      const { client } = setup(501);
      const hook = await renderHook(client);

      await act(async () => {
        await expect(hook().dismiss('a')).rejects.toMatchObject({ status: 501 });
      });

      expect(hook().notifications.map((n) => n.id)).toEqual(['a', 'b']);
      expect(hook().error).toMatchObject({ status: 501 });
    });
  });

  describe('<Inbox/>', () => {
    async function openInbox(props: InboxProps) {
      await render(createElement(Inbox, props));
      await act(async () => container.querySelector('button')?.click());
    }
    const dismissButton = () =>
      container.querySelector<HTMLButtonElement>('button[aria-label="Dismiss Export a"]');

    it('has no dismiss button by default', async () => {
      await openInbox({ client: setup().client });
      expect(container.textContent).toContain('Export a');
      expect(dismissButton()).toBeNull();
    });

    it('with dismissible, the button hides the row without marking it read or clicking it', async () => {
      const { client, posts, counts } = setup();
      const onItemClick = vi.fn();
      await openInbox({ client, dismissible: true, onItemClick });
      const countsBefore = counts();

      await act(async () => dismissButton()?.click());

      expect(container.textContent).not.toContain('Export a');
      expect(container.textContent).toContain('Export b');
      expect(posts()).toEqual(['/notifications/a/dismiss']);
      expect(onItemClick).not.toHaveBeenCalled();
      expect(counts()).toBe(countsBefore + 1);
    });

    it('keeps the row when the server refuses', async () => {
      await openInbox({ client: setup(501).client, dismissible: true });
      await act(async () => dismissButton()?.click());
      expect(container.textContent).toContain('Export a');
    });

    it('hands dismiss to a custom renderItem', async () => {
      const { client, posts } = setup();
      await openInbox({
        client,
        renderItem: (row, { dismiss }) =>
          createElement('button', { id: row.id, type: 'button', onClick: () => dismiss(row.id) }),
      });
      await act(async () => container.querySelector<HTMLButtonElement>('#b')?.click());
      expect(posts()).toEqual(['/notifications/b/dismiss']);
    });
  });
});
