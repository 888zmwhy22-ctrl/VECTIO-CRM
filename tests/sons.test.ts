/**
 * Lot K — le son d'une célébration : un MP3 de cinq secondes au plus, durée
 * MESURÉE sur les trames (règle 3), jamais lue dans ce que dit le fichier.
 */

import { describe, expect, it } from "vitest";
import { dureeMp3Ms, TAILLE_MAX_SON, verifierSonAnimation } from "@/lib/sons";

/** Une trame MPEG-1 Layer III, 128 kbit/s, 44,1 kHz : 417 octets, 26,1 ms. */
function trame(): number[] {
  const octets = new Array(417).fill(0);
  octets.splice(0, 4, 0xff, 0xfb, 0x90, 0x00);
  return octets;
}

/** Un MP3 synthétique de `n` trames, avec une étiquette ID3v2 en tête si demandé. */
function mp3(n: number, avecId3 = false): Uint8Array {
  const id3 = avecId3 ? [0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 20, ...new Array(20).fill(0)] : [];
  return new Uint8Array([...id3, ...Array.from({ length: n }, trame).flat()]);
}

const fichier = (nom: string, contenu: Uint8Array) => ({ nom, tailleOctets: contenu.length, contenu });

describe("la durée d'un MP3", () => {
  it("se mesure trame par trame, étiquette ID3 sautée", () => {
    expect(dureeMp3Ms(mp3(38))).toBe(993);
    expect(dureeMp3Ms(mp3(38, true))).toBe(993);
  });

  it("refuse ce qui n'est pas un MP3, ou un MP3 suivi d'autre chose", () => {
    expect(dureeMp3Ms(new TextEncoder().encode("pas un son du tout"))).toBeNull();
    const colle = new Uint8Array([...mp3(10), ...new Array(4096).fill(0x41)]);
    expect(dureeMp3Ms(colle)).toBeNull();
  });
});

describe("le dépôt d'un son", () => {
  it("accepte un MP3 de cinq secondes au plus", () => {
    const verifie = verifierSonAnimation(fichier("gong.mp3", mp3(190)));
    expect(verifie).toMatchObject({ ok: true, son: { typeMime: "audio/mpeg" } });
    expect(verifie.ok && verifie.son.dureeMs).toBeLessThanOrEqual(5000);
  });

  it("refuse plus de cinq secondes, une autre extension, un faux MP3, un fichier trop lourd", () => {
    expect(verifierSonAnimation(fichier("long.mp3", mp3(200)))).toMatchObject({ ok: false, message: expect.stringContaining("cinq secondes") });
    expect(verifierSonAnimation(fichier("gong.wav", mp3(10)))).toMatchObject({ ok: false, message: expect.stringContaining("MP3") });
    expect(verifierSonAnimation(fichier("faux.mp3", new Uint8Array([0x4d, 0x5a, 0x90, 0])))).toMatchObject({ ok: false });
    const lourd = new Uint8Array(TAILLE_MAX_SON + 1);
    expect(verifierSonAnimation(fichier("lourd.mp3", lourd))).toMatchObject({ ok: false, message: expect.stringContaining("Ko") });
  });
});
