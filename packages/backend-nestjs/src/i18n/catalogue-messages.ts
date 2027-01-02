import type { ServerLocale } from './server-messages';
import type { AppCatalogueDto, AppFieldDto } from '../apps/apps.dto';

/**
 * Translations for every authored display string served by GET /apps
 * (built-in app, action and trigger names, field labels, help text and
 * choice labels), keyed by the English source string. Choice values that
 * are data rather than prose (IANA timezone names) are served unchanged
 * in every locale. User-defined custom connectors are not localized:
 * their strings are user-authored content, not product strings.
 */
export const CATALOGUE_MESSAGES: Record<
  string,
  Record<Exclude<ServerLocale, 'en'>, string>
> = {
  '24-hour time, HH:mm. For example 09:00.': {
    fr: 'Heure au format 24 h, HH:mm. Par exemple 09:00.',
    ca: 'Hora en format 24 h, HH:mm. Per exemple 09:00.',
    es: 'Hora en formato 24 h, HH:mm. Por ejemplo 09:00.',
  },
  'A JSON list or a comma-separated list, e.g. question, bug, praise, spam': {
    fr: 'Une liste JSON ou une liste séparée par des virgules, p. ex. question, bug, praise, spam',
    ca: 'Una llista JSON o una llista separada per comes, p. ex. question, bug, praise, spam',
    es: 'Una lista JSON o una lista separada por comas, p. ej. question, bug, praise, spam',
  },
  'A URL published by an earlier step, such as an attachment.': {
    fr: 'Une URL publiée par une étape précédente, comme une pièce jointe.',
    ca: 'Un URL publicat per un pas anterior, com un adjunt.',
    es: 'Una URL publicada por un paso anterior, como un adjunto.',
  },
  'A bot token from the Discord Developer Portal. Needed by all triggers and by the embed, delete and invite actions.':
    {
      fr: 'Un jeton de bot du Discord Developer Portal. Nécessaire pour tous les déclencheurs et pour les actions embed, delete et invite.',
      ca: 'Un testimoni de bot del Discord Developer Portal. Necessari per a tots els desencadenants i per a les accions embed, delete i invite.',
      es: 'Un token de bot del Discord Developer Portal. Necesario para todos los desencadenantes y para las acciones embed, delete e invite.',
    },
  'A show saved in your Spotify library.': {
    fr: 'Une émission enregistrée dans votre bibliothèque Spotify.',
    ca: 'Un programa desat a la vostra biblioteca de Spotify.',
    es: 'Un programa guardado en tu biblioteca de Spotify.',
  },
  AI: { fr: 'IA', ca: 'IA', es: 'IA' },
  'AI call details': {
    fr: "Détails de l'appel IA",
    ca: "Detalls de la crida d'IA",
    es: 'Detalles de la llamada de IA',
  },
  'API key': { fr: 'Clé API', ca: 'Clau API', es: 'Clave API' },
  'Access token': {
    fr: "Jeton d'accès",
    ca: "Testimoni d'accés",
    es: 'Token de acceso',
  },
  Account: { fr: 'Compte', ca: 'Compte', es: 'Cuenta' },
  'Account id': { fr: 'ID de compte', ca: 'ID de compte', es: 'ID de cuenta' },
  'Add a label': {
    fr: 'Ajouter un libellé',
    ca: 'Afegeix una etiqueta',
    es: 'Añadir una etiqueta',
  },
  'Add account to list': {
    fr: 'Ajouter le compte à la liste',
    ca: 'Afegeix el compte a la llista',
    es: 'Añadir la cuenta a la lista',
  },
  'Add tracks to a playlist': {
    fr: 'Ajouter des titres à une playlist',
    ca: 'Afegeix pistes a una llista de reproducció',
    es: 'Añadir canciones a una playlist',
  },
  'Album ID': { fr: "ID d'album", ca: "ID d'àlbum", es: 'ID de álbum' },
  'Album name': {
    fr: "Nom de l'album",
    ca: "Nom de l'àlbum",
    es: 'Nombre del álbum',
  },
  'Album type': {
    fr: "Type d'album",
    ca: "Tipus d'àlbum",
    es: 'Tipo de álbum',
  },
  Albums: { fr: 'Albums', ca: 'Àlbums', es: 'Álbumes' },
  'Albums and singles': {
    fr: 'Albums et singles',
    ca: 'Àlbums i senzills',
    es: 'Álbumes y sencillos',
  },
  'All-day events have no start time and never fire.': {
    fr: "Les événements de toute la journée n'ont pas d'heure de début et ne se déclenchent jamais.",
    ca: "Els esdeveniments de tot el dia no tenen hora d'inici i mai no s'activen.",
    es: 'Los eventos de todo el día no tienen hora de inicio y nunca se activan.',
  },
  'An incoming webhook on discord.com or discordapp.com, used by send_message. Optional if you connect a bot token.':
    {
      fr: 'Un webhook entrant sur discord.com ou discordapp.com, utilisé par send_message. Facultatif si vous connectez un jeton de bot.',
      ca: 'Un webhook entrant a discord.com o discordapp.com, utilitzat per send_message. Opcional si connecteu un testimoni de bot.',
      es: 'Un webhook entrante en discord.com o discordapp.com, usado por send_message. Opcional si conectas un token de bot.',
    },
  Anthropic: { fr: 'Anthropic', ca: 'Anthropic', es: 'Anthropic' },
  Any: { fr: "N'importe lequel", ca: 'Qualsevol', es: 'Cualquiera' },
  'Artist ID': { fr: "ID d'artiste", ca: "ID d'artista", es: 'ID de artista' },
  'Artist name': {
    fr: "Nom de l'artiste",
    ca: "Nom de l'artista",
    es: 'Nombre del artista',
  },
  Artists: { fr: 'Artistes', ca: 'Artistes', es: 'Artistas' },
  'Artists you follow on Spotify.': {
    fr: 'Artistes que vous suivez sur Spotify.',
    ca: 'Artistes que seguiu a Spotify.',
    es: 'Artistas que sigues en Spotify.',
  },
  'At most 250 characters.': {
    fr: '250 caractères maximum.',
    ca: '250 caràcters com a màxim.',
    es: '250 caracteres como máximo.',
  },
  Attendees: { fr: 'Participants', ca: 'Assistents', es: 'Asistentes' },
  'Author id': {
    fr: "ID de l'auteur",
    ca: "ID de l'autor",
    es: 'ID del autor',
  },
  'Author name': {
    fr: "Nom de l'auteur",
    ca: "Nom de l'autor",
    es: 'Nombre del autor',
  },
  'Base URL': { fr: 'URL de base', ca: 'URL base', es: 'URL base' },
  Becomes: { fr: 'Devient', ca: 'Esdevé', es: 'Pasa a ser' },
  Bio: { fr: 'Bio', ca: 'Bio', es: 'Bio' },
  'Block an account': {
    fr: 'Bloquer un compte',
    ca: 'Bloqueja un compte',
    es: 'Bloquear una cuenta',
  },
  Body: { fr: 'Corps', ca: 'Cos', es: 'Cuerpo' },
  'Body (plain text)': {
    fr: 'Corps (texte brut)',
    ca: 'Cos (text pla)',
    es: 'Cuerpo (texto plano)',
  },
  'Bookmark a status': {
    fr: 'Mettre un statut en favoris',
    ca: 'Desa un estat als marcadors',
    es: 'Guardar un estado en marcadores',
  },
  'Boost a status': {
    fr: 'Booster un statut',
    ca: 'Impulsa un estat',
    es: 'Impulsar un estado',
  },
  Boosts: { fr: 'Boosts', ca: 'Impulsos', es: 'Impulsos' },
  'Bot User OAuth Token': {
    fr: 'Jeton OAuth utilisateur bot',
    ca: "Testimoni OAuth d'usuari bot",
    es: 'Token OAuth de usuario bot',
  },
  'Bot token': {
    fr: 'Jeton de bot',
    ca: 'Testimoni de bot',
    es: 'Token de bot',
  },
  'Broadcaster ID': {
    fr: 'ID du diffuseur',
    ca: 'ID del difusor',
    es: 'ID del difusor',
  },
  'Broadcaster name': {
    fr: 'Nom du diffuseur',
    ca: 'Nom del difusor',
    es: 'Nombre del difusor',
  },
  Calendar: { fr: 'Calendrier', ca: 'Calendari', es: 'Calendario' },
  Categories: { fr: 'Catégories', ca: 'Categories', es: 'Categorías' },
  Category: { fr: 'Catégorie', ca: 'Categoria', es: 'Categoría' },
  Channel: { fr: 'Canal', ca: 'Canal', es: 'Canal' },
  'Channel ID': { fr: 'ID de canal', ca: 'ID de canal', es: 'ID de canal' },
  'Channel id': { fr: 'ID de canal', ca: 'ID de canal', es: 'ID de canal' },
  'Channel name': {
    fr: 'Nom du canal',
    ca: 'Nom del canal',
    es: 'Nombre del canal',
  },
  'Chosen category': {
    fr: 'Catégorie choisie',
    ca: 'Categoria escollida',
    es: 'Categoría elegida',
  },
  'Classify text': {
    fr: 'Classer le texte',
    ca: 'Classifica el text',
    es: 'Clasificar el texto',
  },
  'Colour (decimal)': {
    fr: 'Couleur (décimal)',
    ca: 'Color (decimal)',
    es: 'Color (decimal)',
  },
  'Confidence from 0 to 1': {
    fr: 'Confiance de 0 à 1',
    ca: 'Confiança de 0 a 1',
    es: 'Confianza de 0 a 1',
  },
  Content: { fr: 'Contenu', ca: 'Contingut', es: 'Contenido' },
  'Content warning': {
    fr: 'Avertissement de contenu',
    ca: 'Advertència de contingut',
    es: 'Advertencia de contenido',
  },
  'Cover image': {
    fr: 'Image de couverture',
    ca: 'Imatge de portada',
    es: 'Imagen de portada',
  },
  'Create a database item': {
    fr: 'Créer un élément de base de données',
    ca: 'Crea un element de base de dades',
    es: 'Crear un elemento de base de datos',
  },
  'Create a folder': {
    fr: 'Créer un dossier',
    ca: 'Crea una carpeta',
    es: 'Crear una carpeta',
  },
  'Create a list': {
    fr: 'Créer une liste',
    ca: 'Crea una llista',
    es: 'Crear una lista',
  },
  'Create an event': {
    fr: 'Créer un événement',
    ca: 'Crea un esdeveniment',
    es: 'Crear un evento',
  },
  'Create an invite': {
    fr: 'Créer une invitation',
    ca: 'Crea una invitació',
    es: 'Crear una invitación',
  },
  "Create one in your provider's console. When the server runs the deterministic model, any value works and nothing leaves the machine.":
    {
      fr: "Créez-en une dans la console de votre fournisseur. Quand le serveur utilise le modèle déterministe, n'importe quelle valeur convient et rien ne quitte la machine.",
      ca: "Crea'n una a la consola del vostre proveïdor. Quan el servidor utilitza el model determinista, qualsevol valor funciona i res no surt de la màquina.",
      es: 'Crea una en la consola de tu proveedor. Cuando el servidor usa el modelo determinista, cualquier valor funciona y nada sale de la máquina.',
    },
  'Created at': { fr: 'Créé le', ca: 'Creat el', es: 'Creado el' },
  'Created by (user ID)': {
    fr: 'Créé par (ID utilisateur)',
    ca: "Creat per (ID d'usuari)",
    es: 'Creado por (ID de usuario)',
  },
  DELETE: { fr: 'DELETE', ca: 'DELETE', es: 'DELETE' },
  Database: { fr: 'Base de données', ca: 'Base de dades', es: 'Base de datos' },
  'Database item property changed': {
    fr: "Propriété d'élément de base de données modifiée",
    ca: "Propietat d'element de base de dades modificada",
    es: 'Propiedad de elemento de base de datos modificada',
  },
  'Day of week': {
    fr: 'Jour de la semaine',
    ca: 'Dia de la setmana',
    es: 'Día de la semana',
  },
  Days: { fr: 'Jours', ca: 'Dies', es: 'Días' },
  DeepSeek: { fr: 'DeepSeek', ca: 'DeepSeek', es: 'DeepSeek' },
  'Delete a message': {
    fr: 'Supprimer un message',
    ca: 'Suprimeix un missatge',
    es: 'Eliminar un mensaje',
  },
  'Delete a status': {
    fr: 'Supprimer un statut',
    ca: 'Suprimeix un estat',
    es: 'Eliminar un estado',
  },
  Description: { fr: 'Description', ca: 'Descripció', es: 'Descripción' },
  Direct: { fr: 'Direct', ca: 'Directe', es: 'Directo' },
  Discord: { fr: 'Discord', ca: 'Discord', es: 'Discord' },
  'Display name': {
    fr: 'Nom affiché',
    ca: 'Nom visible',
    es: 'Nombre visible',
  },
  Document: { fr: 'Document', ca: 'Document', es: 'Documento' },
  'Dry run': {
    fr: 'Exécution à blanc',
    ca: 'Execució en sec',
    es: 'Ejecución en seco',
  },
  'Duration (ms)': { fr: 'Durée (ms)', ca: 'Durada (ms)', es: 'Duración (ms)' },
  'Duration (seconds)': {
    fr: 'Durée (secondes)',
    ca: 'Durada (segons)',
    es: 'Duración (segundos)',
  },
  Emoji: { fr: 'Emoji', ca: 'Emoji', es: 'Emoji' },
  'Emoji name without colons, e.g. ticket. Skin-tone variants match the base name.':
    {
      fr: "Nom d'emoji sans deux-points, p. ex. ticket. Les variantes de teint correspondent au nom de base.",
      ca: "Nom d'emoji sense dos punts, p. ex. ticket. Les variants de to de pell coincideixen amb el nom base.",
      es: 'Nombre de emoji sin dos puntos, p. ej. ticket. Las variantes de tono de piel coinciden con el nombre base.',
    },
  'Empty means My Drive.': {
    fr: 'Vide signifie Mon Drive.',
    ca: 'Buit vol dir El meu Drive.',
    es: 'Vacío significa Mi Drive.',
  },
  'Enable Developer Mode in Discord and copy the channel id.': {
    fr: "Activez le mode développeur dans Discord et copiez l'ID du canal.",
    ca: "Activeu el mode de desenvolupador a Discord i copieu l'ID del canal.",
    es: 'Activa el modo desarrollador en Discord y copia el ID del canal.',
  },
  End: { fr: 'Fin', ca: 'Fi', es: 'Fin' },
  'Episode ID': {
    fr: "ID d'épisode",
    ca: "ID d'episodi",
    es: 'ID de episodio',
  },
  'Episode name': {
    fr: "Nom de l'épisode",
    ca: "Nom de l'episodi",
    es: 'Nombre del episodio',
  },
  'Event ID': {
    fr: "ID d'événement",
    ca: "ID d'esdeveniment",
    es: 'ID de evento',
  },
  'Event link': {
    fr: "Lien de l'événement",
    ca: "Enllaç de l'esdeveniment",
    es: 'Enlace del evento',
  },
  'Event starting soon': {
    fr: 'Événement bientôt',
    ca: 'Esdeveniment aviat',
    es: 'Evento pronto',
  },
  'Every X minutes': {
    fr: 'Toutes les X minutes',
    ca: 'Cada X minuts',
    es: 'Cada X minutos',
  },
  'Every day at': {
    fr: 'Chaque jour à',
    ca: 'Cada dia a les',
    es: 'Cada día a las',
  },
  'Expires after (seconds)': {
    fr: 'Expire après (secondes)',
    ca: 'Caduca després de (segons)',
    es: 'Caduca después de (segundos)',
  },
  'Explain what happened to the moderators.': {
    fr: "Expliquez ce qui s'est passé aux modérateurs.",
    ca: 'Expliqueu què ha passat als moderadors.',
    es: 'Explica qué ha pasado a los moderadores.',
  },
  'Extra instructions': {
    fr: 'Instructions supplémentaires',
    ca: 'Instruccions addicionals',
    es: 'Instrucciones adicionales',
  },
  'Extra properties, keyed by property name.': {
    fr: 'Propriétés supplémentaires, indexées par nom de propriété.',
    ca: 'Propietats addicionals, indexades pel nom de la propietat.',
    es: 'Propiedades adicionales, indexadas por nombre de propiedad.',
  },
  'Extract fields': {
    fr: 'Extraire les champs',
    ca: 'Extreu els camps',
    es: 'Extraer los campos',
  },
  'Favourite a status': {
    fr: 'Mettre un statut en favori',
    ca: 'Marca un estat com a favorit',
    es: 'Marcar un estado como favorito',
  },
  Favourites: { fr: 'Favoris', ca: 'Favorits', es: 'Favoritos' },
  'Fields to publish': {
    fr: 'Champs à publier',
    ca: 'Camps per publicar',
    es: 'Campos para publicar',
  },
  File: { fr: 'Fichier', ca: 'Fitxer', es: 'Archivo' },
  'File ID': { fr: 'ID de fichier', ca: 'ID de fitxer', es: 'ID de archivo' },
  'File URL': {
    fr: 'URL du fichier',
    ca: 'URL del fitxer',
    es: 'URL del archivo',
  },
  'File type': {
    fr: 'Type de fichier',
    ca: 'Tipus de fitxer',
    es: 'Tipo de archivo',
  },
  'File updated': {
    fr: 'Fichier mis à jour',
    ca: 'Fitxer actualitzat',
    es: 'Archivo actualizado',
  },
  'Find ids with the search action or your instance profile URL.': {
    fr: "Trouvez les ID avec l'action de recherche ou l'URL de votre profil d'instance.",
    ca: "Troba els ID amb l'acció de cerca o l'URL del vostre perfil d'instància.",
    es: 'Encuentra los ID con la acción de búsqueda o la URL de tu perfil de instancia.',
  },
  'Fixed categories removed from the text before it is sent to the model and restored in the answer: email, phone, card. Comma-separated; empty means all three.':
    {
      fr: 'Catégories fixes retirées du texte avant son envoi au modèle et rétablies dans la réponse : email, phone, card. Séparées par des virgules ; vide signifie les trois.',
      ca: 'Categories fixes que s’eliminen del text abans d’enviar-lo al model i es restauren a la resposta: email, phone, card. Separades per comes; buit vol dir totes tres.',
      es: 'Categorías fijas que se eliminan del texto antes de enviarlo al modelo y se restauran en la respuesta: email, phone, card. Separadas por comas; vacío significa las tres.',
    },
  Folder: { fr: 'Dossier', ca: 'Carpeta', es: 'Carpeta' },
  'Folder ID': {
    fr: 'ID de dossier',
    ca: 'ID de carpeta',
    es: 'ID de carpeta',
  },
  'Follow an account': {
    fr: 'Suivre un compte',
    ca: 'Segueix un compte',
    es: 'Seguir una cuenta',
  },
  'Followed at': { fr: 'Suivi le', ca: 'Seguit el', es: 'Seguido el' },
  'Follower ID': {
    fr: "ID d'abonné",
    ca: 'ID de seguidor',
    es: 'ID de seguidor',
  },
  'Follower name': {
    fr: "Nom de l'abonné",
    ca: 'Nom del seguidor',
    es: 'Nombre del seguidor',
  },
  Followers: { fr: 'Abonnés', ca: 'Seguidors', es: 'Seguidores' },
  'Followers only': {
    fr: 'Abonnés uniquement',
    ca: 'Només seguidors',
    es: 'Solo seguidores',
  },
  Friday: { fr: 'Vendredi', ca: 'Divendres', es: 'Viernes' },
  From: { fr: 'De', ca: 'De', es: 'De' },
  GET: { fr: 'GET', ca: 'GET', es: 'GET' },
  Gmail: { fr: 'Gmail', ca: 'Gmail', es: 'Gmail' },
  'Gmail message id, usually mapped from a Gmail trigger.': {
    fr: 'ID de message Gmail, généralement mappé depuis un déclencheur Gmail.',
    ca: "ID de missatge de Gmail, normalment mapejat des d'un desencadenant de Gmail.",
    es: 'ID de mensaje de Gmail, normalmente mapeado desde un desencadenante de Gmail.',
  },
  'Gmail search syntax, e.g. from:boss@company.com has:attachment': {
    fr: 'Syntaxe de recherche Gmail, p. ex. from:boss@company.com has:attachment',
    ca: 'Sintaxi de cerca de Gmail, p. ex. from:boss@company.com has:attachment',
    es: 'Sintaxis de búsqueda de Gmail, p. ej. from:boss@company.com has:attachment',
  },
  'Google Calendar': {
    fr: 'Google Calendar',
    ca: 'Google Calendar',
    es: 'Google Calendar',
  },
  'Google Drive': {
    fr: 'Google Drive',
    ca: 'Google Drive',
    es: 'Google Drive',
  },
  'Google Gemini': {
    fr: 'Google Gemini',
    ca: 'Google Gemini',
    es: 'Google Gemini',
  },
  'Google OAuth access token. Triggers need https://www.googleapis.com/auth/calendar.readonly. Creating and updating events need https://www.googleapis.com/auth/calendar.events. The token lasts about an hour.':
    {
      fr: "Jeton d'accès OAuth Google. Les déclencheurs exigent https://www.googleapis.com/auth/calendar.readonly. La création et la mise à jour d'événements exigent https://www.googleapis.com/auth/calendar.events. Le jeton dure environ une heure.",
      ca: "Testimoni d'accés OAuth de Google. Els desencadenants necessiten https://www.googleapis.com/auth/calendar.readonly. Crear i actualitzar esdeveniments necessita https://www.googleapis.com/auth/calendar.events. El testimoni dura aproximadament una hora.",
      es: 'Token de acceso OAuth de Google. Los desencadenantes necesitan https://www.googleapis.com/auth/calendar.readonly. Crear y actualizar eventos necesita https://www.googleapis.com/auth/calendar.events. El token dura aproximadamente una hora.',
    },
  'Google OAuth access token. Triggers need https://www.googleapis.com/auth/drive.readonly. Uploading a file and creating a folder need https://www.googleapis.com/auth/drive.file. The token lasts about an hour.':
    {
      fr: "Jeton d'accès OAuth Google. Les déclencheurs exigent https://www.googleapis.com/auth/drive.readonly. L'envoi de fichier et la création de dossier exigent https://www.googleapis.com/auth/drive.file. Le jeton dure environ une heure.",
      ca: "Testimoni d'accés OAuth de Google. Els desencadenants necessiten https://www.googleapis.com/auth/drive.readonly. Pujar un fitxer i crear una carpeta necessita https://www.googleapis.com/auth/drive.file. El testimoni dura aproximadament una hora.",
      es: 'Token de acceso OAuth de Google. Los desencadenantes necesitan https://www.googleapis.com/auth/drive.readonly. Subir un archivo y crear una carpeta necesita https://www.googleapis.com/auth/drive.file. El token dura aproximadamente una hora.',
    },
  'Google OAuth access token. Triggers need https://www.googleapis.com/auth/gmail.readonly. Sending needs https://www.googleapis.com/auth/gmail.send. Adding a label needs https://www.googleapis.com/auth/gmail.modify. The token lasts about an hour.':
    {
      fr: "Jeton d'accès OAuth Google. Les déclencheurs exigent https://www.googleapis.com/auth/gmail.readonly. L'envoi exige https://www.googleapis.com/auth/gmail.send. L'ajout de libellé exige https://www.googleapis.com/auth/gmail.modify. Le jeton dure environ une heure.",
      ca: "Testimoni d'accés OAuth de Google. Els desencadenants necessiten https://www.googleapis.com/auth/gmail.readonly. Enviar necessita https://www.googleapis.com/auth/gmail.send. Afegir una etiqueta necessita https://www.googleapis.com/auth/gmail.modify. El testimoni dura aproximadament una hora.",
      es: 'Token de acceso OAuth de Google. Los desencadenantes necesitan https://www.googleapis.com/auth/gmail.readonly. Enviar necesita https://www.googleapis.com/auth/gmail.send. Añadir una etiqueta necesita https://www.googleapis.com/auth/gmail.modify. El token dura aproximadamente una hora.',
    },
  'Google OAuth refresh token. Without it the connection stops working when the access token expires.':
    {
      fr: "Jeton de rafraîchissement OAuth Google. Sans lui, la connexion cesse de fonctionner à l'expiration du jeton d'accès.",
      ca: "Testimoni de renovació OAuth de Google. Sense ell, la connexió deixa de funcionar quan caduca el testimoni d'accés.",
      es: 'Token de renovación OAuth de Google. Sin él, la conexión deja de funcionar cuando caduca el token de acceso.',
    },
  Groq: { fr: 'Groq', ca: 'Groq', es: 'Groq' },
  HTTP: { fr: 'HTTP', ca: 'HTTP', es: 'HTTP' },
  'HTTP poll': { fr: 'Sondage HTTP', ca: 'Sondeig HTTP', es: 'Sondeo HTTP' },
  'HTTP request': {
    fr: 'Requête HTTP',
    ca: 'Sol·licitud HTTP',
    es: 'Solicitud HTTP',
  },
  Handle: { fr: 'Identifiant', ca: 'Identificador', es: 'Identificador' },
  'Has attachments': {
    fr: 'A des pièces jointes',
    ca: 'Té adjunts',
    es: 'Tiene adjuntos',
  },
  Hashtag: { fr: 'Hashtag', ca: 'Hashtag', es: 'Hashtag' },
  'Headers (JSON)': {
    fr: 'En-têtes (JSON)',
    ca: 'Capçaleres (JSON)',
    es: 'Cabeceras (JSON)',
  },
  'How long the poll stays open, in seconds.': {
    fr: "Durée d'ouverture du sondage, en secondes.",
    ca: 'Quant de temps queda obert el sondeig, en segons.',
    es: 'Cuánto tiempo permanece abierta la encuesta, en segundos.',
  },
  'Id of an uploaded media file, usually a {{ }} reference to an earlier step output (for example an HTTP response fileId).':
    {
      fr: 'ID d’un fichier média téléversé, généralement une référence {{ }} à la sortie d’une étape précédente (par exemple le fileId d’une réponse HTTP).',
      ca: 'ID d’un fitxer multimèdia pujat, normalment una referència {{ }} a la sortida d’un pas anterior (per exemple el fileId d’una resposta HTTP).',
      es: 'ID de un archivo multimedia subido, normalmente una referencia {{ }} a la salida de un paso anterior (por ejemplo el fileId de una respuesta HTTP).',
    },
  'Ignore bot messages': {
    fr: 'Ignorer les messages des bots',
    ca: 'Ignora els missatges dels bots',
    es: 'Ignorar los mensajes de los bots',
  },
  Image: { fr: 'Image', ca: 'Imatge', es: 'Imagen' },
  'Instance URL': {
    fr: "URL de l'instance",
    ca: 'URL de la instància',
    es: 'URL de la instancia',
  },
  'Interval (minutes)': {
    fr: 'Intervalle (minutes)',
    ca: 'Interval (minuts)',
    es: 'Intervalo (minutos)',
  },
  'Invite URL': {
    fr: "URL d'invitation",
    ca: "URL d'invitació",
    es: 'URL de invitación',
  },
  'Invite code': {
    fr: "Code d'invitation",
    ca: "Codi d'invitació",
    es: 'Código de invitación',
  },
  'JSON list of {"key", "type", "description"}; type is string, number, boolean or list. Each key becomes {{ this_step.key }}.':
    {
      fr: 'Liste JSON de {"key", "type", "description"} ; type vaut string, number, boolean ou list. Chaque clé devient {{ this_step.key }}.',
      ca: 'Llista JSON de {"key", "type", "description"}; el tipus és string, number, boolean o list. Cada clau esdevé {{ this_step.key }}.',
      es: 'Lista JSON de {"key", "type", "description"}; el tipo es string, number, boolean o list. Cada clave se convierte en {{ this_step.key }}.',
    },
  'Joined at': { fr: 'Rejoint le', ca: "S'ha unit el", es: 'Se unió el' },
  'Keep on to avoid loops when a Slack action posts to the same channel.': {
    fr: 'Laissez activé pour éviter les boucles quand une action Slack publie dans le même canal.',
    ca: 'Deixa-ho activat per evitar bucles quan una acció de Slack publica al mateix canal.',
    es: 'Déjalo activado para evitar bucles cuando una acción de Slack publica en el mismo canal.',
  },
  Label: { fr: 'Libellé', ca: 'Etiqueta', es: 'Etiqueta' },
  'Label ID': {
    fr: 'ID de libellé',
    ca: "ID d'etiqueta",
    es: 'ID de etiqueta',
  },
  'Label name. It is created when it does not exist yet.': {
    fr: "Nom du libellé. Il est créé s'il n'existe pas encore.",
    ca: "Nom de l'etiqueta. Es crea si encara no existeix.",
    es: 'Nombre de la etiqueta. Se crea si aún no existe.',
  },
  Labels: { fr: 'Libellés', ca: 'Etiquetes', es: 'Etiquetas' },
  'Language code': {
    fr: 'Code de langue',
    ca: "Codi d'idioma",
    es: 'Código de idioma',
  },
  'Last edited at': {
    fr: 'Dernière modification le',
    ca: 'Darrera edició el',
    es: 'Última edición el',
  },
  'Last modified by': {
    fr: 'Dernière modification par',
    ca: 'Darrera modificació per',
    es: 'Última modificación por',
  },
  'Leave empty to fire every day.': {
    fr: 'Laissez vide pour se déclencher chaque jour.',
    ca: "Deixa buit perquè s'activi cada dia.",
    es: 'Deja vacío para que se active cada día.',
  },
  'Leave empty to use the timezone set on your account.': {
    fr: 'Laissez vide pour utiliser le fuseau horaire de votre compte.',
    ca: 'Deixa buit per utilitzar la zona horària del vostre compte.',
    es: 'Deja vacío para usar la zona horaria de tu cuenta.',
  },
  'Leave empty to watch every channel the bot is in.': {
    fr: 'Laissez vide pour surveiller tous les canaux du bot.',
    ca: 'Deixa buit per vigilar tots els canals del bot.',
    es: 'Deja vacío para vigilar todos los canales del bot.',
  },
  'Leave empty to watch every file in the folder.': {
    fr: 'Laissez vide pour surveiller tous les fichiers du dossier.',
    ca: 'Deixa buit per vigilar tots els fitxers de la carpeta.',
    es: 'Deja vacío para vigilar todos los archivos de la carpeta.',
  },
  'Leave empty to watch mentions and new statuses.': {
    fr: 'Laissez vide pour surveiller les mentions et les nouveaux statuts.',
    ca: 'Deixa buit per vigilar esments i estats nous.',
    es: 'Deja vacío para vigilar menciones y estados nuevos.',
  },
  Link: { fr: 'Lien', ca: 'Enllaç', es: 'Enlace' },
  'List id': { fr: 'ID de liste', ca: 'ID de llista', es: 'ID de lista' },
  'List title': {
    fr: 'Titre de la liste',
    ca: 'Títol de la llista',
    es: 'Título de la lista',
  },
  Location: { fr: 'Lieu', ca: 'Ubicació', es: 'Ubicación' },
  'MIME type': { fr: 'Type MIME', ca: 'Tipus MIME', es: 'Tipo MIME' },
  Mastodon: { fr: 'Mastodon', ca: 'Mastodon', es: 'Mastodon' },
  'Maximum uses': {
    fr: 'Utilisations maximum',
    ca: 'Usos màxims',
    es: 'Usos máximos',
  },
  'Meet link': { fr: 'Lien Meet', ca: 'Enllaç de Meet', es: 'Enlace de Meet' },
  Mentions: { fr: 'Mentions', ca: 'Esments', es: 'Menciones' },
  Message: { fr: 'Message', ca: 'Missatge', es: 'Mensaje' },
  'Message ID': {
    fr: 'ID de message',
    ca: 'ID de missatge',
    es: 'ID de mensaje',
  },
  'Message author id': {
    fr: "ID de l'auteur du message",
    ca: "ID de l'autor del missatge",
    es: 'ID del autor del mensaje',
  },
  'Message id': {
    fr: 'ID de message',
    ca: 'ID de missatge',
    es: 'ID de mensaje',
  },
  'Message text': {
    fr: 'Texte du message',
    ca: 'Text del missatge',
    es: 'Texto del mensaje',
  },
  'Message timestamp': {
    fr: 'Horodatage du message',
    ca: 'Marca de temps del missatge',
    es: 'Marca de tiempo del mensaje',
  },
  Method: { fr: 'Méthode', ca: 'Mètode', es: 'Método' },
  'Minutes before': {
    fr: 'Minutes avant',
    ca: 'Minuts abans',
    es: 'Minutos antes',
  },
  'Minutes between runs, at least 5. The first run is one interval after the workflow is enabled.':
    {
      fr: "Minutes entre les exécutions, au moins 5. La première exécution a lieu un intervalle après l'activation du workflow.",
      ca: "Minuts entre execucions, com a mínim 5. La primera execució és un interval després d'activar el flux.",
      es: 'Minutos entre ejecuciones, al menos 5. La primera ejecución es un intervalo después de activar el flujo.',
    },
  Mistral: { fr: 'Mistral', ca: 'Mistral', es: 'Mistral' },
  Model: { fr: 'Modèle', ca: 'Model', es: 'Modelo' },
  'Modified at': { fr: 'Modifié le', ca: 'Modificat el', es: 'Modificado el' },
  Monday: { fr: 'Lundi', ca: 'Dilluns', es: 'Lunes' },
  'Multiple choices': {
    fr: 'Choix multiples',
    ca: 'Selecció múltiple',
    es: 'Selección múltiple',
  },
  'Mute an account': {
    fr: 'Rendre un compte muet',
    ca: 'Silencia un compte',
    es: 'Silenciar una cuenta',
  },
  Name: { fr: 'Nom', ca: 'Nom', es: 'Nombre' },
  'New direct message': {
    fr: 'Nouveau message direct',
    ca: 'Nou missatge directe',
    es: 'Nuevo mensaje directo',
  },
  'New email matching search': {
    fr: 'Nouvel e-mail correspondant à la recherche',
    ca: 'Nou correu que coincideix amb la cerca',
    es: 'Nuevo correo que coincide con la búsqueda',
  },
  'New event created': {
    fr: 'Nouvel événement créé',
    ca: 'Nou esdeveniment creat',
    es: 'Nuevo evento creado',
  },
  'New favourite': {
    fr: 'Nouveau favori',
    ca: 'Nou favorit',
    es: 'Nuevo favorito',
  },
  'New file in folder': {
    fr: 'Nouveau fichier dans le dossier',
    ca: 'Nou fitxer a la carpeta',
    es: 'Nuevo archivo en la carpeta',
  },
  'New follower': {
    fr: 'Nouvel abonné',
    ca: 'Nou seguidor',
    es: 'Nuevo seguidor',
  },
  'New followers': {
    fr: 'Nouveaux abonnés',
    ca: 'Nous seguidors',
    es: 'Nuevos seguidores',
  },
  'New item in database': {
    fr: 'Nouvel élément dans la base de données',
    ca: 'Nou element a la base de dades',
    es: 'Nuevo elemento en la base de datos',
  },
  'New member': { fr: 'Nouveau membre', ca: 'Nou membre', es: 'Nuevo miembro' },
  'New mention': {
    fr: 'Nouvelle mention',
    ca: 'Nou esment',
    es: 'Nueva mención',
  },
  'New message in channel': {
    fr: 'Nouveau message dans le canal',
    ca: 'Nou missatge al canal',
    es: 'Nuevo mensaje en el canal',
  },
  'New notification': {
    fr: 'Nouvelle notification',
    ca: 'Nova notificació',
    es: 'Nueva notificación',
  },
  'New podcast episode': {
    fr: 'Nouvel épisode de podcast',
    ca: 'Nou episodi de podcast',
    es: 'Nuevo episodio de podcast',
  },
  'New poll vote': {
    fr: 'Nouveau vote au sondage',
    ca: 'Nou vot al sondeig',
    es: 'Nuevo voto en la encuesta',
  },
  'New release by artist': {
    fr: "Nouvelle sortie de l'artiste",
    ca: "Nou llançament de l'artista",
    es: 'Nuevo lanzamiento del artista',
  },
  'New starred email': {
    fr: 'Nouvel e-mail favori',
    ca: 'Nou correu destacat',
    es: 'Nuevo correo destacado',
  },
  'New status from an account': {
    fr: "Nouveau statut d'un compte",
    ca: "Nou estat d'un compte",
    es: 'Nuevo estado de una cuenta',
  },
  'New status in home timeline': {
    fr: "Nouveau statut dans le fil d'accueil",
    ca: 'Nou estat al fil principal',
    es: 'Nuevo estado en la cronología principal',
  },
  'New status with hashtag': {
    fr: 'Nouveau statut avec hashtag',
    ca: 'Nou estat amb hashtag',
    es: 'Nuevo estado con hashtag',
  },
  'New statuses': {
    fr: 'Nouveaux statuts',
    ca: 'Nous estats',
    es: 'Nuevos estados',
  },
  'New thread': { fr: 'Nouveau fil', ca: 'Nou fil', es: 'Nuevo hilo' },
  'New value': { fr: 'Nouvelle valeur', ca: 'Nou valor', es: 'Nuevo valor' },
  Nobody: { fr: 'Personne', ca: 'Ningú', es: 'Nadie' },
  'Notification id': {
    fr: 'ID de notification',
    ca: 'ID de notificació',
    es: 'ID de notificación',
  },
  'Notification types': {
    fr: 'Types de notifications',
    ca: 'Tipus de notificacions',
    es: 'Tipos de notificaciones',
  },
  Notion: { fr: 'Notion', ca: 'Notion', es: 'Notion' },
  'Old value': {
    fr: 'Ancienne valeur',
    ca: 'Valor antic',
    es: 'Valor anterior',
  },
  'Only databases shared with the integration are listed.': {
    fr: "Seules les bases de données partagées avec l'intégration sont listées.",
    ca: 'Només es llisten les bases de dades compartides amb la integració.',
    es: 'Solo se listan las bases de datos compartidas con la integración.',
  },
  'Only events whose title contains this text (case-insensitive).': {
    fr: 'Seuls les événements dont le titre contient ce texte (insensible à la casse).',
    ca: 'Només els esdeveniments el títol dels quals conté aquest text (sense distinció de majúscules).',
    es: 'Solo eventos cuyo título contiene este texto (sin distinción de mayúsculas).',
  },
  'Only fire when the message contains this keyword (case-insensitive).': {
    fr: 'Ne se déclenche que si le message contient ce mot-clé (insensible à la casse).',
    ca: "Només s'activa quan el missatge conté aquesta paraula clau (sense distinció de majúscules).",
    es: 'Solo se activa cuando el mensaje contiene esta palabra clave (sin distinción de mayúsculas).',
  },
  'Only fire when the property changes to this value (case-insensitive). For multi-select, people or relation: when this item is added. Leave empty for any change.':
    {
      fr: 'Ne se déclenche que si la propriété prend cette valeur (insensible à la casse). Pour multi-select, people ou relation : quand cet élément est ajouté. Laissez vide pour tout changement.',
      ca: "Només s'activa quan la propietat canvia a aquest valor (sense distinció de majúscules). Per a multi-select, people o relation: quan s'afegeix aquest element. Deixa buit per a qualsevol canvi.",
      es: 'Solo se activa cuando la propiedad cambia a este valor (sin distinción de mayúsculas). Para multi-select, people o relation: cuando se añade este elemento. Deja vacío para cualquier cambio.',
    },
  'Only for "Other (OpenAI-compatible)": the API root that ends before /chat/completions, for example https://example.com/v1. It must be a public https address.':
    {
      fr: 'Réservé à « Other (OpenAI-compatible) » : la racine API qui se termine avant /chat/completions, par exemple https://example.com/v1. Elle doit être une adresse https publique.',
      ca: 'Només per a "Other (OpenAI-compatible)": l\'arrel de l\'API que acaba abans de /chat/completions, per exemple https://example.com/v1. Ha de ser una adreça https pública.',
      es: 'Solo para "Other (OpenAI-compatible)": la raíz de la API que termina antes de /chat/completions, por ejemplo https://example.com/v1. Debe ser una dirección https pública.',
    },
  OpenAI: { fr: 'OpenAI', ca: 'OpenAI', es: 'OpenAI' },
  OpenRouter: { fr: 'OpenRouter', ca: 'OpenRouter', es: 'OpenRouter' },
  'Optional comma-separated status ids to include in the report.': {
    fr: 'ID de statuts facultatifs, séparés par des virgules, à inclure dans le rapport.',
    ca: "ID d'estats opcionals separats per comes per incloure a l'informe.",
    es: 'ID de estados opcionales separados por comas para incluir en el informe.',
  },
  'Optional declared audio duration. Checked against the AI_AUDIO_MAX_SECONDS limit when set.':
    {
      fr: 'Durée audio déclarée, facultative. Comparée à la limite AI_AUDIO_MAX_SECONDS si elle est renseignée.',
      ca: 'Durada d’àudio declarada, opcional. Es comprova amb el límit AI_AUDIO_MAX_SECONDS si s’indica.',
      es: 'Duración de audio declarada, opcional. Se comprueba con el límite AI_AUDIO_MAX_SECONDS si se indica.',
    },
  'Optional guidance added to the prompt.': {
    fr: 'Guide facultatif ajouté au prompt.',
    ca: "Orientació opcional afegida a l'indicador.",
    es: 'Orientación opcional añadida al prompt.',
  },
  Options: { fr: 'Options', ca: 'Opcions', es: 'Opciones' },
  'Organizer email': {
    fr: "E-mail de l'organisateur",
    ca: "Correu de l'organitzador",
    es: 'Correo del organizador',
  },
  'Other (OpenAI-compatible)': {
    fr: 'Autre (compatible OpenAI)',
    ca: 'Altre (compatible amb OpenAI)',
    es: 'Otro (compatible con OpenAI)',
  },
  'Owner email': {
    fr: 'E-mail du propriétaire',
    ca: 'Correu del propietari',
    es: 'Correo del propietario',
  },
  PATCH: { fr: 'PATCH', ca: 'PATCH', es: 'PATCH' },
  PDF: { fr: 'PDF', ca: 'PDF', es: 'PDF' },
  POST: { fr: 'POST', ca: 'POST', es: 'POST' },
  PUT: { fr: 'PUT', ca: 'PUT', es: 'PUT' },
  'Page ID': { fr: 'ID de page', ca: 'ID de pàgina', es: 'ID de página' },
  'Parent channel id': {
    fr: 'ID du canal parent',
    ca: 'ID del canal pare',
    es: 'ID del canal padre',
  },
  'Parent folder': {
    fr: 'Dossier parent',
    ca: 'Carpeta pare',
    es: 'Carpeta padre',
  },
  'People I follow': {
    fr: 'Personnes que je suis',
    ca: 'Persones que segueixo',
    es: 'Personas que sigo',
  },
  'People in this list': {
    fr: 'Personnes dans cette liste',
    ca: 'Persones en aquesta llista',
    es: 'Personas en esta lista',
  },
  Permalink: {
    fr: 'Lien permanent',
    ca: 'Enllaç permanent',
    es: 'Enlace permanente',
  },
  'Pin a status': {
    fr: 'Épingler un statut',
    ca: 'Fixa un estat',
    es: 'Fijar un estado',
  },
  'Pin the versioned instructions this node sends, e.g. classify@1. Leave empty to use the active version.':
    {
      fr: 'Épinglez les instructions versionnées envoyées par ce nœud, p. ex. classify@1. Laissez vide pour utiliser la version active.',
      ca: 'Fixa les instruccions versionades que envia aquest node, p. ex. classify@1. Deixa buit per utilitzar la versió activa.',
      es: 'Fija las instrucciones versionadas que envía este nodo, p. ej. classify@1. Deja vacío para usar la versión activa.',
    },
  Playlist: { fr: 'Playlist', ca: 'Llista de reproducció', es: 'Playlist' },
  'Playlist ID': {
    fr: 'ID de playlist',
    ca: 'ID de llista de reproducció',
    es: 'ID de playlist',
  },
  'Playlist id, spotify:playlist: URI, or open.spotify.com URL.': {
    fr: 'ID de playlist, URI spotify:playlist:, ou URL open.spotify.com.',
    ca: "ID de llista de reproducció, URI spotify:playlist:, o URL d'open.spotify.com.",
    es: 'ID de playlist, URI spotify:playlist:, o URL de open.spotify.com.',
  },
  'Poll results': {
    fr: 'Résultats du sondage',
    ca: 'Resultats del sondeig',
    es: 'Resultados de la encuesta',
  },
  'Post a poll': {
    fr: 'Publier un sondage',
    ca: 'Publica un sondeig',
    es: 'Publicar una encuesta',
  },
  'Post a status': {
    fr: 'Publier un statut',
    ca: 'Publica un estat',
    es: 'Publicar un estado',
  },
  'Preferences → Development → New application, with read:notifications and write:statuses.':
    {
      fr: 'Préférences → Development → New application, avec read:notifications et write:statuses.',
      ca: 'Preferències → Development → New application, amb read:notifications i write:statuses.',
      es: 'Preferencias → Development → New application, con read:notifications y write:statuses.',
    },
  'Prompt version': {
    fr: 'Version du prompt',
    ca: "Versió de l'indicador",
    es: 'Versión del prompt',
  },
  Properties: { fr: 'Propriétés', ca: 'Propietats', es: 'Propiedades' },
  Property: { fr: 'Propriété', ca: 'Propietat', es: 'Propiedad' },
  Provider: { fr: 'Fournisseur', ca: 'Proveïdor', es: 'Proveedor' },
  Public: { fr: 'Public', ca: 'Públic', es: 'Público' },
  'Public channels of the connected workspace.': {
    fr: "Canaux publics de l'espace de travail connecté.",
    ca: "Canals públics de l'espai de treball connectat.",
    es: 'Canales públicos del espacio de trabajo conectado.',
  },
  'Publish the request that would be sent under meta.request, without calling the model.':
    {
      fr: 'Publiez la requête qui serait envoyée sous meta.request, sans appeler le modèle.',
      ca: "Publica la sol·licitud que s'enviaria sota meta.request, sense cridar el model.",
      es: 'Publica la solicitud que se enviaría bajo meta.request, sin llamar al modelo.',
    },
  Question: { fr: 'Question', ca: 'Pregunta', es: 'Pregunta' },
  'Reacting user id': {
    fr: "ID de l'utilisateur qui réagit",
    ca: "ID de l'usuari que reacciona",
    es: 'ID del usuario que reacciona',
  },
  'Reaction added': {
    fr: 'Réaction ajoutée',
    ca: 'Reacció afegida',
    es: 'Reacción añadida',
  },
  Reason: { fr: 'Raison', ca: 'Motiu', es: 'Motivo' },
  'Received at': { fr: 'Reçu le', ca: 'Rebut el', es: 'Recibido el' },
  'Redact personal data': {
    fr: 'Masquer les données personnelles',
    ca: 'Oculta les dades personals',
    es: 'Ocultar los datos personales',
  },
  'Refresh token': {
    fr: 'Jeton de rafraîchissement',
    ca: 'Testimoni de renovació',
    es: 'Token de renovación',
  },
  'Release date': {
    fr: 'Date de sortie',
    ca: 'Data de llançament',
    es: 'Fecha de lanzamiento',
  },
  'Release type': {
    fr: 'Type de sortie',
    ca: 'Tipus de llançament',
    es: 'Tipo de lanzamiento',
  },
  'Remove bookmark': {
    fr: 'Retirer le favori',
    ca: 'Elimina el marcador',
    es: 'Quitar el marcador',
  },
  Replies: { fr: 'Réponses', ca: 'Respostes', es: 'Respuestas' },
  'Reply to status id': {
    fr: 'ID du statut auquel répondre',
    ca: "ID de l'estat al qual respondre",
    es: 'ID del estado al que responder',
  },
  'Report an account': {
    fr: 'Signaler un compte',
    ca: 'Denuncia un compte',
    es: 'Denunciar una cuenta',
  },
  'Report id': {
    fr: 'ID du signalement',
    ca: 'ID de la denúncia',
    es: 'ID de la denuncia',
  },
  'Reuse identical results': {
    fr: 'Réutiliser les résultats identiques',
    ca: 'Reutilitza resultats idèntics',
    es: 'Reutilizar resultados idénticos',
  },
  Saturday: { fr: 'Samedi', ca: 'Dissabte', es: 'Sábado' },
  'Save to library': {
    fr: 'Enregistrer dans la bibliothèque',
    ca: 'Desa a la biblioteca',
    es: 'Guardar en la biblioteca',
  },
  Saved: { fr: 'Enregistré', ca: 'Desat', es: 'Guardado' },
  'Scheduled time': {
    fr: 'Heure programmée',
    ca: 'Hora programada',
    es: 'Hora programada',
  },
  'Search query': {
    fr: 'Requête de recherche',
    ca: 'Consulta de cerca',
    es: 'Consulta de búsqueda',
  },
  'Send a channel message': {
    fr: 'Envoyer un message au canal',
    ca: 'Envia un missatge al canal',
    es: 'Enviar un mensaje al canal',
  },
  'Send a message': {
    fr: 'Envoyer un message',
    ca: 'Envia un missatge',
    es: 'Enviar un mensaje',
  },
  'Send an email': {
    fr: 'Envoyer un e-mail',
    ca: 'Envia un correu',
    es: 'Enviar un correo',
  },
  'Send an embed': {
    fr: 'Envoyer un embed',
    ca: 'Envia un embed',
    es: 'Enviar un embed',
  },
  'Separate options with commas. Between 2 and 4 options are allowed.': {
    fr: 'Séparez les options par des virgules. Entre 2 et 4 options sont autorisées.',
    ca: 'Separa les opcions amb comes. Es permeten entre 2 i 4 opcions.',
    es: 'Separa las opciones con comas. Se permiten entre 2 y 4 opciones.',
  },
  'Serve an identical earlier request from the cache instead of calling the model again.':
    {
      fr: 'Servir depuis le cache une requête identique antérieure au lieu de rappeler le modèle.',
      ca: 'Serveix des del cache una sol·licitud idèntica anterior en lloc de cridar el model de nou.',
      es: 'Sirve desde la caché una solicitud idéntica anterior en lugar de llamar al modelo de nuevo.',
    },
  'Server id': {
    fr: 'ID de serveur',
    ca: 'ID de servidor',
    es: 'ID de servidor',
  },
  'Set the channel topic': {
    fr: 'Définir le sujet du canal',
    ca: 'Estableix el tema del canal',
    es: 'Establecer el tema del canal',
  },
  'Short justification': {
    fr: 'Justification courte',
    ca: 'Justificació breu',
    es: 'Justificación breve',
  },
  Show: { fr: 'Émission', ca: 'Programa', es: 'Programa' },
  'Show name': {
    fr: "Nom de l'émission",
    ca: 'Nom del programa',
    es: 'Nombre del programa',
  },
  'Signing secret': {
    fr: 'Secret de signature',
    ca: 'Secret de signatura',
    es: 'Secreto de firma',
  },
  Singles: { fr: 'Singles', ca: 'Senzills', es: 'Sencillos' },
  'Size (bytes)': {
    fr: 'Taille (octets)',
    ca: 'Mida (bytes)',
    es: 'Tamaño (bytes)',
  },
  Slack: { fr: 'Slack', ca: 'Slack', es: 'Slack' },
  'Snapshot ID': {
    fr: "ID d'instantané",
    ca: "ID d'instantània",
    es: 'ID de instantánea',
  },
  Snippet: { fr: 'Extrait', ca: 'Fragment', es: 'Fragmento' },
  Spotify: { fr: 'Spotify', ca: 'Spotify', es: 'Spotify' },
  'Spotify OAuth access token. Triggers need user-follow-read and user-library-read. Saving tracks needs user-library-modify. Adding tracks to a playlist needs playlist-modify-public or playlist-modify-private.':
    {
      fr: "Jeton d'accès OAuth Spotify. Les déclencheurs exigent user-follow-read et user-library-read. L'enregistrement de titres exige user-library-modify. L'ajout à une playlist exige playlist-modify-public ou playlist-modify-private.",
      ca: "Testimoni d'accés OAuth de Spotify. Els desencadenants necessiten user-follow-read i user-library-read. Desar pistes necessita user-library-modify. Afegir pistes a una llista necessita playlist-modify-public o playlist-modify-private.",
      es: 'Token de acceso OAuth de Spotify. Los desencadenantes necesitan user-follow-read y user-library-read. Guardar canciones necesita user-library-modify. Añadir canciones a una playlist necesita playlist-modify-public o playlist-modify-private.',
    },
  'Spotify OAuth refresh token. Without it the connection stops working when the access token expires.':
    {
      fr: "Jeton de rafraîchissement OAuth Spotify. Sans lui, la connexion cesse de fonctionner à l'expiration du jeton d'accès.",
      ca: "Testimoni de renovació OAuth de Spotify. Sense ell, la connexió deixa de funcionar quan caduca el testimoni d'accés.",
      es: 'Token de renovación OAuth de Spotify. Sin él, la conexión deja de funcionar cuando caduca el token de acceso.',
    },
  'Spotify link': {
    fr: 'Lien Spotify',
    ca: 'Enllaç de Spotify',
    es: 'Enlace de Spotify',
  },
  Spreadsheet: { fr: 'Tableur', ca: 'Full de càlcul', es: 'Hoja de cálculo' },
  Start: { fr: 'Début', ca: 'Inici', es: 'Inicio' },
  'Started at': { fr: 'Commencé le', ca: 'Iniciat el', es: 'Iniciado el' },
  'Status URL': {
    fr: 'URL du statut',
    ca: "URL de l'estat",
    es: 'URL del estado',
  },
  'Status content': {
    fr: 'Contenu du statut',
    ca: "Contingut de l'estat",
    es: 'Contenido del estado',
  },
  'Status id': { fr: 'ID de statut', ca: "ID d'estat", es: 'ID de estado' },
  'Status ids': { fr: 'ID de statuts', ca: "ID d'estats", es: 'ID de estados' },
  'Status text': {
    fr: 'Texte du statut',
    ca: "Text de l'estat",
    es: 'Texto del estado',
  },
  Statuses: { fr: 'Statuts', ca: 'Estats', es: 'Estados' },
  'Stream URL': { fr: 'URL du flux', ca: 'URL del flux', es: 'URL del stream' },
  'Stream goes live': {
    fr: 'Le flux passe en direct',
    ca: 'El flux esdevé en directe',
    es: 'El stream pasa a directo',
  },
  Subject: { fr: 'Sujet', ca: 'Assumpte', es: 'Asunto' },
  Sunday: { fr: 'Dimanche', ca: 'Diumenge', es: 'Domingo' },
  Text: { fr: 'Texte', ca: 'Text', es: 'Texto' },
  'Text contains': {
    fr: 'Le texte contient',
    ca: 'El text conté',
    es: 'El texto contiene',
  },
  'The company that issued the key. Pick "Other (OpenAI-compatible)" for any service that speaks the OpenAI chat completions API.':
    {
      fr: "La société qui a émis la clé. Choisissez « Other (OpenAI-compatible) » pour tout service parlant l'API chat completions d'OpenAI.",
      ca: 'La companyia que va emetre la clau. Tria "Other (OpenAI-compatible)" per a qualsevol servei que parli l\'API chat completions d\'OpenAI.',
      es: 'La empresa que emitió la clave. Elige "Other (OpenAI-compatible)" para cualquier servicio que hable la API chat completions de OpenAI.',
    },
  'The model id exactly as your provider names it. Optional for Anthropic, where the server default is used.':
    {
      fr: "L'ID du modèle exactement tel que votre fournisseur le nomme. Facultatif pour Anthropic, où le défaut du serveur est utilisé.",
      ca: "L'ID del model tal com el nomena el vostre proveïdor, exactament. Opcional per a Anthropic, on s'utilitza el valor per defecte del servidor.",
      es: 'El ID del modelo tal como lo nombra tu proveedor, exactamente. Opcional para Anthropic, donde se usa el valor por defecto del servidor.',
    },
  'The property id, or its name.': {
    fr: "L'ID de la propriété, ou son nom.",
    ca: "L'ID de la propietat, o el seu nom.",
    es: 'El ID de la propiedad, o su nombre.',
  },
  'The text shown above the poll options.': {
    fr: 'Le texte affiché au-dessus des options du sondage.',
    ca: 'El text que es mostra sobre les opcions del sondeig.',
    es: 'El texto que se muestra sobre las opciones de la encuesta.',
  },
  'The text the model reads, usually a {{ }} reference to an earlier step.': {
    fr: 'Le texte lu par le modèle, généralement une référence {{ }} à une étape précédente.',
    ca: 'El text que llegeix el model, normalment una referència {{ }} a un pas anterior.',
    es: 'El texto que lee el modelo, normalmente una referencia {{ }} a un paso anterior.',
  },
  'Thread ID': { fr: 'ID de fil', ca: 'ID de fil', es: 'ID de hilo' },
  'Thread id': { fr: 'ID de fil', ca: 'ID de fil', es: 'ID de hilo' },
  'Thread timestamp': {
    fr: 'Horodatage du fil',
    ca: 'Marca de temps del fil',
    es: 'Marca de tiempo del hilo',
  },
  Thursday: { fr: 'Jeudi', ca: 'Dijous', es: 'Jueves' },
  Time: { fr: 'Heure', ca: 'Hora', es: 'Hora' },
  Timer: { fr: 'Minuteur', ca: 'Temporitzador', es: 'Temporizador' },
  Timezone: { fr: 'Fuseau horaire', ca: 'Zona horària', es: 'Zona horaria' },
  Title: { fr: 'Titre', ca: 'Títol', es: 'Título' },
  'Title contains': {
    fr: 'Le titre contient',
    ca: 'El títol conté',
    es: 'El título contiene',
  },
  To: { fr: 'À', ca: 'A', es: 'Para' },
  Topic: { fr: 'Sujet', ca: 'Tema', es: 'Tema' },
  'Track URIs': {
    fr: 'URI de titres',
    ca: 'URI de pistes',
    es: 'URI de canciones',
  },
  'Transcribe or describe media': {
    fr: 'Transcrire ou décrire un média',
    ca: 'Transcriu o descriu un fitxer multimèdia',
    es: 'Transcribir o describir un archivo multimedia',
  },
  'Transcript or image description text': {
    fr: 'Texte de la transcription ou de la description d’image',
    ca: 'Text de la transcripció o de la descripció de la imatge',
    es: 'Texto de la transcripción o de la descripción de la imagen',
  },
  Tuesday: { fr: 'Mardi', ca: 'Dimarts', es: 'Martes' },
  Twitch: { fr: 'Twitch', ca: 'Twitch', es: 'Twitch' },
  'Twitch OAuth refresh token. Without it the connection stops working when the access token expires, after about four hours.':
    {
      fr: "Jeton de rafraîchissement OAuth Twitch. Sans lui, la connexion cesse de fonctionner à l'expiration du jeton d'accès, après environ quatre heures.",
      ca: "Testimoni de renovació OAuth de Twitch. Sense ell, la connexió deixa de funcionar quan caduca el testimoni d'accés, després d'unes quatre hores.",
      es: 'Token de renovación OAuth de Twitch. Sin él, la conexión deja de funcionar cuando caduca el token de acceso, tras unas cuatro horas.',
    },
  'Twitch channel name, as in twitch.tv/<name>.': {
    fr: 'Nom du canal Twitch, comme dans twitch.tv/<name>.',
    ca: 'Nom del canal de Twitch, com a twitch.tv/<name>.',
    es: 'Nombre del canal de Twitch, como en twitch.tv/<name>.',
  },
  'Twitch user access token issued for this application, with the scopes user:write:chat, channel:manage:broadcast, moderator:read:followers.':
    {
      fr: "Jeton d'accès utilisateur Twitch émis pour cette application, avec les scopes user:write:chat, channel:manage:broadcast et moderator:read:followers.",
      ca: "Testimoni d'accés d'usuari de Twitch emès per a aquesta aplicació, amb els àmbits user:write:chat, channel:manage:broadcast i moderator:read:followers.",
      es: 'Token de acceso de usuario de Twitch emitido para esta aplicación, con los ámbitos user:write:chat, channel:manage:broadcast y moderator:read:followers.',
    },
  Type: { fr: 'Type', ca: 'Tipus', es: 'Tipo' },
  URL: { fr: 'URL', ca: 'URL', es: 'URL' },
  'Unblock an account': {
    fr: 'Débloquer un compte',
    ca: 'Desbloqueja un compte',
    es: 'Desbloquear una cuenta',
  },
  Unlisted: { fr: 'Non répertorié', ca: 'No llistat', es: 'Sin listar' },
  'Unmute an account': {
    fr: 'Rendre la parole à un compte',
    ca: 'Treu el silenci a un compte',
    es: 'Quitar el silencio a una cuenta',
  },
  'Unpin a status': {
    fr: 'Désépingler un statut',
    ca: 'Desfixa un estat',
    es: 'Desfijar un estado',
  },
  'Update a page property': {
    fr: 'Mettre à jour une propriété de page',
    ca: 'Actualitza una propietat de pàgina',
    es: 'Actualizar una propiedad de página',
  },
  'Update an event': {
    fr: 'Mettre à jour un événement',
    ca: 'Actualitza un esdeveniment',
    es: 'Actualizar un evento',
  },
  'Update profile': {
    fr: 'Mettre à jour le profil',
    ca: 'Actualitza el perfil',
    es: 'Actualizar el perfil',
  },
  'Upload a file': {
    fr: 'Envoyer un fichier',
    ca: 'Puja un fitxer',
    es: 'Subir un archivo',
  },
  'Use a reference from an earlier step, e.g. {{ trigger.statusId }}': {
    fr: "Utilisez une référence d'une étape précédente, p. ex. {{ trigger.statusId }}",
    ca: "Utilitza una referència d'un pas anterior, p. ex. {{ trigger.statusId }}",
    es: 'Usa una referencia de un paso anterior, p. ej. {{ trigger.statusId }}',
  },
  'Use an output reference, e.g. {{ trigger.accountId }}': {
    fr: 'Utilisez une référence de sortie, p. ex. {{ trigger.accountId }}',
    ca: 'Utilitza una referència de sortida, p. ex. {{ trigger.accountId }}',
    es: 'Usa una referencia de salida, p. ej. {{ trigger.accountId }}',
  },
  'Use {{ trigger.content }} to include a value from an earlier node.': {
    fr: "Utilisez {{ trigger.content }} pour inclure une valeur d'un nœud précédent.",
    ca: "Utilitza {{ trigger.content }} per incloure un valor d'un node anterior.",
    es: 'Usa {{ trigger.content }} para incluir un valor de un nodo anterior.',
  },
  'Use {{ trigger.statusContent }} to reference an earlier node.': {
    fr: 'Utilisez {{ trigger.statusContent }} pour référencer un nœud précédent.',
    ca: 'Utilitza {{ trigger.statusContent }} per referenciar un node anterior.',
    es: 'Usa {{ trigger.statusContent }} para referenciar un nodo anterior.',
  },
  'User id': { fr: 'ID utilisateur', ca: "ID d'usuari", es: 'ID de usuario' },
  Username: {
    fr: "Nom d'utilisateur",
    ca: "Nom d'usuari",
    es: 'Nombre de usuario',
  },
  'Usually mapped from a Calendar trigger.': {
    fr: 'Généralement mappé depuis un déclencheur Calendar.',
    ca: "Normalment mapejat des d'un desencadenant de Calendar.",
    es: 'Normalmente mapeado desde un desencadenante de Calendar.',
  },
  'Usually mapped from a Notion trigger.': {
    fr: 'Généralement mappé depuis un déclencheur Notion.',
    ca: "Normalment mapejat des d'un desencadenant de Notion.",
    es: 'Normalmente mapeado desde un desencadenante de Notion.',
  },
  Value: { fr: 'Valeur', ca: 'Valor', es: 'Valor' },
  Visibility: { fr: 'Visibilité', ca: 'Visibilitat', es: 'Visibilidad' },
  'Webhook URL': {
    fr: 'URL du webhook',
    ca: 'URL del webhook',
    es: 'URL del webhook',
  },
  Wednesday: { fr: 'Mercredi', ca: 'Dimecres', es: 'Miércoles' },
  'Without the #, for example: opensource': {
    fr: 'Sans le #, par exemple : opensource',
    ca: 'Sense el #, per exemple: opensource',
    es: 'Sin el #, por ejemplo: opensource',
  },
  'Your Slack app > Basic Information > App Credentials > Signing Secret. Then, under Event Subscriptions, set the Request URL to <API URL>/hooks/slack/<your App ID> and subscribe to the bot events message.channels and reaction_added.':
    {
      fr: 'Votre application Slack > Basic Information > App Credentials > Signing Secret. Ensuite, sous Event Subscriptions, définissez la Request URL sur <API URL>/hooks/slack/<your App ID> et abonnez-vous aux événements de bot message.channels et reaction_added.',
      ca: 'La vostra aplicació de Slack > Basic Information > App Credentials > Signing Secret. Després, a Event Subscriptions, establiu la Request URL a <API URL>/hooks/slack/<your App ID> i subscriviu-vos als esdeveniments de bot message.channels i reaction_added.',
      es: 'Tu aplicación de Slack > Basic Information > App Credentials > Signing Secret. Después, en Event Subscriptions, establece la Request URL en <API URL>/hooks/slack/<your App ID> y suscríbete a los eventos de bot message.channels y reaction_added.',
    },
  'Your Slack app > OAuth & Permissions > Bot User OAuth Token (xoxb-…). Bot scopes: channels:history, channels:read, reactions:read, users:read, chat:write, channels:manage. Install the app to your workspace after adding them.':
    {
      fr: "Votre application Slack > OAuth & Permissions > Bot User OAuth Token (xoxb-…). Scopes de bot : channels:history, channels:read, reactions:read, users:read, chat:write, channels:manage. Installez l'application dans votre espace de travail après les avoir ajoutés.",
      ca: "La vostra aplicació de Slack > OAuth & Permissions > Bot User OAuth Token (xoxb-…). Àmbits de bot: channels:history, channels:read, reactions:read, users:read, chat:write, channels:manage. Instal·leu l'aplicació al vostre espai de treball després d'afegir-los.",
      es: 'Tu aplicación de Slack > OAuth & Permissions > Bot User OAuth Token (xoxb-…). Ámbitos de bot: channels:history, channels:read, reactions:read, users:read, chat:write, channels:manage. Instala la aplicación en tu espacio de trabajo después de añadirlos.',
    },
  'Your instance, for example https://mastodon.social': {
    fr: 'Votre instance, par exemple https://mastodon.social',
    ca: 'La vostra instància, per exemple https://mastodon.social',
    es: 'Tu instancia, por ejemplo https://mastodon.social',
  },
  mime: {
    fr: 'type MIME',
    ca: 'tipus MIME',
    es: 'tipo MIME',
  },
  sha256: {
    fr: 'sha256',
    ca: 'sha256',
    es: 'sha256',
  },
  sizeBytes: {
    fr: 'taille en octets',
    ca: 'mida en bytes',
    es: 'tamaño en bytes',
  },
  'spotify:track: URIs, ids, or open.spotify.com track URLs.': {
    fr: 'URI spotify:track:, ID ou URL de titre open.spotify.com.',
    ca: "URI spotify:track:, ID o URL de pista d'open.spotify.com.",
    es: 'URI spotify:track:, ID o URL de canción de open.spotify.com.',
  },
  'spotify:track: URIs, usually mapped from a new release.': {
    fr: 'URI spotify:track:, généralement mappées depuis une nouvelle sortie.',
    ca: "URI spotify:track:, normalment mapejats des d'un nou llançament.",
    es: 'URI spotify:track:, normalmente mapeados desde un nuevo lanzamiento.',
  },
};

const DATA_VALUE_PATTERN = /^([A-Za-z_]+\/)+[A-Za-z_-]+$/;

/** IANA timezone names and similar data values are identical in every locale. */
export function isCatalogueDataValue(text: string): boolean {
  return text === 'UTC' || DATA_VALUE_PATTERN.test(text);
}

export function localizeCatalogueString(
  text: string,
  locale: ServerLocale,
): string {
  if (locale === 'en' || isCatalogueDataValue(text)) return text;
  return CATALOGUE_MESSAGES[text]?.[locale] ?? text;
}

function localizeField(field: AppFieldDto, locale: ServerLocale): AppFieldDto {
  return {
    ...field,
    label: localizeCatalogueString(field.label, locale),
    helpText: field.helpText
      ? localizeCatalogueString(field.helpText, locale)
      : field.helpText,
    choices: field.choices
      ? Object.fromEntries(
          Object.entries(field.choices).map(([value, label]) => [
            value,
            localizeCatalogueString(label, locale),
          ]),
        )
      : field.choices,
  };
}

function localizeRecord(
  record: Record<string, AppFieldDto[]>,
  locale: ServerLocale,
): Record<string, AppFieldDto[]> {
  return Object.fromEntries(
    Object.entries(record).map(([key, fields]) => [
      key,
      fields.map((field) => localizeField(field, locale)),
    ]),
  );
}

export function localizeCatalogueDto(
  dto: AppCatalogueDto,
  locale: ServerLocale,
): AppCatalogueDto {
  if (locale === 'en') return dto;
  const localizeNames = (record: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(record).map(([key, name]) => [
        key,
        localizeCatalogueString(name, locale),
      ]),
    );
  return {
    ...dto,
    name: localizeCatalogueString(dto.name, locale),
    auth: {
      ...dto.auth,
      fields: dto.auth.fields.map((field) => localizeField(field, locale)),
    },
    triggers: localizeNames(dto.triggers),
    actions: localizeNames(dto.actions),
    triggerFields: localizeRecord(dto.triggerFields, locale),
    actionFields: localizeRecord(dto.actionFields, locale),
    triggerOutputs: localizeRecord(dto.triggerOutputs, locale),
    actionOutputs: localizeRecord(dto.actionOutputs, locale),
  };
}

/** Every authored display string in a catalogue DTO (data values included). */
export function catalogueDisplayStrings(dto: AppCatalogueDto): string[] {
  const out = new Set<string>();
  const add = (value: string | undefined) => {
    if (value && value.trim()) out.add(value);
  };
  add(dto.name);
  Object.values(dto.triggers).forEach(add);
  Object.values(dto.actions).forEach(add);
  const walk = (fields: AppFieldDto[]) =>
    fields.forEach((field) => {
      add(field.label);
      add(field.helpText);
      if (field.choices) Object.values(field.choices).forEach(add);
    });
  walk(dto.auth.fields);
  Object.values(dto.triggerFields).forEach(walk);
  Object.values(dto.actionFields).forEach(walk);
  Object.values(dto.triggerOutputs).forEach(walk);
  Object.values(dto.actionOutputs).forEach(walk);
  return [...out];
}
