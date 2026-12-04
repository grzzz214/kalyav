import React from 'react';
import { Redirect } from 'expo-router';
import { routeAccueil } from '../services/controleur';

export default function Accueil() {
  return <Redirect href={routeAccueil() as never} />;
}
