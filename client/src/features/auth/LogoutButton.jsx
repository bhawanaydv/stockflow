import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { logout } from './authSlice.js';

export function LogoutButton({ className }) {
  const dispatch = useDispatch();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleClick() {
    setSending(true);
    setFailed(false);
    try {
      await dispatch(logout());
    } catch {
      setFailed(true);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button type="button" disabled={sending} onClick={handleClick} className={className}>Log out</button>
      {failed && (
        <span role="alert" className="rounded-md bg-red-50 px-2 py-1 text-sm text-red-800">
          Could not log out. You are still logged in.
        </span>
      )}
    </>
  );
}
