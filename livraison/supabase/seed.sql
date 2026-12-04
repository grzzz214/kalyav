-- Données d'exemple pour un projet Supabase de développement (PAS en production).
-- Prérequis : créer d'abord un compte manager dans Authentication > Users, puis
-- remplacer :manager_id ci-dessous par son identifiant (ou supprimer la ligne profils).
-- Ensuite, connecté en manager : select public.creer_code_activation('<id du livreur>');
-- pour obtenir le code à saisir dans l'app.

insert into public.societes (id, nom, lien_confidentialite, reglages) values (
  '11111111-1111-4111-8111-111111111111',
  'Kalyav Express (démo)',
  'https://kalyav.exemple/confidentialite',
  '{"communication": {"plagesAppel": [{"debut": "08:00", "fin": "20:00"}]}, "conservation_positions_jours": 60}'
);

insert into public.depots (id, societe_id, nom, lat, lon) values
  ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 'Dépôt Nantes Centre', 47.2105, -1.5480);

insert into public.livreurs (id, societe_id, prenom, nom, depot_id) values
  ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'Karim', 'Démo', '22222222-2222-4222-8222-222222222222');

insert into public.vehicules (societe_id, nom, immatriculation, hauteur_m, ptac_kg, longueur_m, app_navigation) values
  ('11111111-1111-4111-8111-111111111111', 'Utilitaire 12 m³', 'GH-123-JK', 2.5, 3500, 5.9, 'waze'),
  ('11111111-1111-4111-8111-111111111111', 'Fourgon grand volume 20 m³', 'FD-482-PL', 3.1, 3500, 7.0, 'sygic_truck'),
  ('11111111-1111-4111-8111-111111111111', 'Porteur 19 t', 'AB-456-CD', 3.8, 19000, 9.5, 'tomtom_go');

-- Numéros fictifs : 06 39 98 xx xx, tranche que l'ARCEP réserve aux œuvres de fiction (À VÉRIFIER avant tout envoi réel).
insert into public.clients (id, societe_id, nom, telephone, sms_seulement, supprimer_telephone_le) values
  ('44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111111', 'Mme Leroy', '+33639980001', false, current_date + 30),
  ('44444444-4444-4444-8444-444444444402', '11111111-1111-4111-8111-111111111111', 'M. Martin', '+33639980002', false, current_date + 30),
  ('44444444-4444-4444-8444-444444444403', '11111111-1111-4111-8111-111111111111', 'M. Bernard', '+33639980003', true, current_date + 30);

insert into public.tournees (id, societe_id, depot_id, livreur_id, date, statut, publiee_le) values
  ('55555555-5555-4555-8555-555555555555', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222',
   '33333333-3333-4333-8333-333333333333', current_date, 'publiee', now());

insert into public.arrets (societe_id, tournee_id, ordre, adresse, ville, lat, lon, creneau_debut, creneau_fin, attributs, acces, client_id, client_nom, sms_seulement, colis, preuve_exigee) values
  ('11111111-1111-4111-8111-111111111111', '55555555-5555-4555-8555-555555555555', 1, '12 rue Crébillon', 'Nantes', 47.2137, -1.5612,
   date_trunc('hour', now()), date_trunc('hour', now()) + interval '3 hours', '{digicode}', '{"digicode": "4B12", "etage": 3, "ascenseur": true}',
   '44444444-4444-4444-8444-444444444401', 'Mme Leroy', false, '{"nombre": 1, "poidsKg": 2, "references": ["KX-4810"]}', 'photo'),
  ('11111111-1111-4111-8111-111111111111', '55555555-5555-4555-8555-555555555555', 2, '28 rue de Strasbourg', 'Nantes', 47.2178, -1.5526,
   date_trunc('hour', now()), date_trunc('hour', now()) + interval '3 hours', '{fragile}', '{"interphone": "MARTIN", "etage": 1, "ascenseur": false}',
   '44444444-4444-4444-8444-444444444402', 'M. Martin', false, '{"nombre": 1, "poidsKg": 4, "references": ["KX-4817"]}', 'photo'),
  ('11111111-1111-4111-8111-111111111111', '55555555-5555-4555-8555-555555555555', 3, '9 allée Baco', 'Nantes', 47.2141, -1.5468,
   date_trunc('hour', now()) + interval '1 hour', date_trunc('hour', now()) + interval '4 hours', '{}', '{"etage": 5, "ascenseur": true, "interphone": "BERNARD"}',
   '44444444-4444-4444-8444-444444444403', 'M. Bernard', true, '{"nombre": 1, "poidsKg": null, "references": ["KX-4824"]}', 'photo');

-- insert into public.profils (id, societe_id, role) values (':manager_id', '11111111-1111-4111-8111-111111111111', 'manager');
