import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { checkSession } from './features/auth/authSlice.js';
import { AppRoutes } from './routes/AppRoutes.jsx';

export function App() {
  const dispatch = useDispatch();

  useEffect(() => {
    dispatch(checkSession());
  }, [dispatch]);

  return <AppRoutes />;
}
