import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { api } from '../../services/api.js';

async function isUp(path) {
  try {
    const { data } = await api.get(path);
    return data.success === true;
  } catch {
    return false;
  }
}

export const fetchHealth = createAsyncThunk('health/fetch', async () => {
  const [server, database] = await Promise.all([isUp('/health'), isUp('/health/db')]);
  return { server, database };
});

const healthSlice = createSlice({
  name: 'health',
  initialState: { loading: true, server: false, database: false },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchHealth.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchHealth.fulfilled, (state, action) => {
        state.loading = false;
        state.server = action.payload.server;
        state.database = action.payload.database;
      });
  },
});

export const healthReducer = healthSlice.reducer;
