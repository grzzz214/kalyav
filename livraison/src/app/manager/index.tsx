import React from 'react';
import { Redirect } from 'expo-router';

export default function AccueilManager() {
  return <Redirect href="/manager/live" />;
}
