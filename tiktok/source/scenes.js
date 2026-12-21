// Spécification des 4 vidéos TikTok Lignée (texte à l'écran, 1080x1920)
const V = '/home/user/LIGNEE/videos/';
const P = '/home/user/LIGNEE/images/souvenirs/';
module.exports = [
  { id: '1-doudou-armoire', scenes: [
    { bg: V+'rideaux-soleil.mp4', d: 3.2, top: 'Que faire de ses vêtements', big: 'encore dans l\u2019armoire ?' },
    { bg: V+'photos-mains.mp4', d: 3.0, big: 'Les donner\u00a0? Impossible.', small: 'Les garder dans un carton\u00a0? Non plus.' },
    { bg: V+'couture-machine.mp4', d: 3.2, top: 'Une couturière les coud', big: 'à la main, en France.' },
    { photo: P+'doudou.webp', d: 3.6, kicker: 'Le doudou souvenir', big: 'Sa chemise, son pull,\ndevenus un doudou.' },
    { bg: V+'couture-gros-plan.mp4', d: 3.0, top: 'Un pour chaque petit-enfant', big: '99\u00a0€', small: 'puis 79\u00a0€ les suivants' },
    { end: true, d: 3.4, big: 'Ce qui compte\nse transmet.' },
  ]},
  { id: '2-coussin-chemise', scenes: [
    { bg: V+'brume-campagne.mp4', d: 3.0, top: 'La chemise qu\u2019il portait', big: 'tous les dimanches.' },
    { bg: V+'couture-gros-plan.mp4', d: 3.2, big: 'On la coud.\nLes boutons restent.' },
    { photo: P+'coussin.webp', d: 3.6, kicker: 'Le coussin souvenir', big: 'Sur le canapé,\nou dans son fauteuil.' },
    { bg: V+'photos-mains.mp4', d: 3.0, top: 'Un pour chacun de ceux qui l\u2019aimaient', big: '69\u00a0€', small: 'puis 55\u00a0€ le coussin suivant' },
    { end: true, d: 3.4, big: 'Sa chemise,\ntoujours près de vous.' },
  ]},
  { id: '3-comment-ca-marche', scenes: [
    { bg: V+'photos-boite.mp4', d: 3.0, top: 'Ses vêtements deviennent', big: 'un souvenir.\nComment\u00a0?' },
    { bg: V+'aube-champs.mp4', d: 2.8, step: '1', big: 'Vous commandez\nen ligne.', small: 'maison-lignee.fr' },
    { bg: V+'rideaux-soleil.mp4', d: 2.8, step: '2', big: 'Vous nous confiez\nses vêtements.', small: 'Avec notre guide d\u2019envoi.' },
    { bg: V+'couture-machine.mp4', d: 3.0, step: '3', big: 'La couturière coud\nà la main.', small: 'Vous recevez des photos pendant la confection.' },
    { photo: P+'doudou.webp', d: 3.2, step: '4', big: 'Vous recevez\nson souvenir.', small: 'Avec les tissus restants et une carte signée.' },
    { end: true, d: 3.4, big: 'Rien n\u2019est coupé\nsans votre accord.' },
  ]},
  { id: '4-six-souvenirs', scenes: [
    { bg: V+'photos-mains.mp4', d: 2.8, top: 'Six façons de garder', big: 'quelqu\u2019un près de soi.' },
    { photo: P+'doudou.webp', d: 1.9, num: '1', kicker: 'Le doudou', big: 'Cousu dans ses vêtements', price: '99\u00a0€' },
    { photo: P+'coussin.webp', d: 1.9, num: '2', kicker: 'Le coussin', big: 'Sa chemise, sur le canapé', price: '69\u00a0€' },
    { photo: P+'cadre.webp', d: 1.9, num: '3', kicker: 'Le cadre', big: 'Sa photo, dans son tissu', price: '69\u00a0€' },
    { photo: P+'boite.webp', d: 1.9, num: '4', kicker: 'La boîte en bois', big: 'Ses lettres, sa montre', price: '149\u00a0€' },
    { photo: P+'bijou.webp', d: 1.9, num: '5', kicker: 'Le bijou empreinte', big: 'Son empreinte, sur vous', price: '129\u00a0€' },
    { photo: P+'plaque.webp', d: 1.9, num: '6', kicker: 'La plaque gravée', big: 'Son nom, pour longtemps', price: '89\u00a0€' },
    { end: true, d: 3.4, big: 'Lequel lui\nressemble\u00a0?' },
  ]},
];
