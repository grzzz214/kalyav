import React from 'react';
import { Redirect, Slot, usePathname } from 'expo-router';
import { useManager } from '../../services/manager';

/** Toutes les pages manager exigent une session d'encadrant (admin ou manager). */
export default function MiseEnPageManager() {
  const session = useManager((s) => s.session);
  const chemin = usePathname();
  if (!session && chemin !== '/manager/connexion') return <Redirect href="/manager/connexion" />;
  return <Slot />;
}
