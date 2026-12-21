import { publicMetadata } from "@/features/seo/metadata";
import { GameGrid } from "@/features/games/game-grid";
import { HomeOpenMatches } from "@/features/home/home-open-matches";
import { HomeBanners } from "@/features/home/home-banners";
import { PageShell } from "@/components/layout/page-shell";

export default function Home() {
  return (
    <PageShell>
      <HomeBanners />
      <HomeOpenMatches />
      <section className="mt-4" aria-labelledby="games-title">
        <h2 className="mb-4 text-2xl font-medium tracking-tight" id="games-title">
          Jogos
        </h2>
        <GameGrid sort="most-played" />
      </section>
    </PageShell>
  );
}

export async function generateMetadata() { return publicMetadata("/"); }
