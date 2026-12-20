import axios from 'axios';
import { getRuntimeApiUrl } from './runtimeUrls';

export const API_URL = getRuntimeApiUrl();

export const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json'
  }
});

api.interceptors.request.use((config) => {
  config.baseURL = getRuntimeApiUrl();
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('auctionos_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const message = error.response?.data?.message || error.message || 'An error occurred';
    return Promise.reject(new Error(message));
  }
);
