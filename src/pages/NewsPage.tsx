import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Eye, Calendar, Newspaper, Clock } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { LazyImage } from '../components/LazyImage';

interface Article {
  id: number;
  title: string;
  slug: string;
  summary: string;
  body: string;
  thumbnail: string;
  views: number;
  created_at: string;
}

function renderRichBody(body: string): React.ReactNode[] {
  const lines = body.split(/\r?\n/);
  const nodes: React.ReactNode[] = [];

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      nodes.push(<div key={`sp-${idx}`} className="h-2" />);
      return;
    }

    // Markdown image ![alt](url)
    const mdImg = line.match(/^!\[(.*?)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)$/i);
    if (mdImg) {
      const [, caption, src] = mdImg;
      nodes.push(
        <figure key={`img-${idx}`} className="my-5 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 shadow-sm">
          <img
            src={src}
            alt={caption || 'Ảnh minh họa bài viết'}
            loading="lazy"
            className="w-full max-h-[460px] object-contain mx-auto bg-slate-950/5 dark:bg-slate-950"
          />
          {caption && (
            <figcaption className="px-4 py-2 text-xs italic text-center text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-700">
              {caption}
            </figcaption>
          )}
        </figure>
      );
      return;
    }

    // Tag [img]url[/img]
    const tagImg = line.match(/^\[img\](https?:\/\/[^\s\[]+|\/[^\s\[]+)\[\/img\]$/i);
    if (tagImg) {
      nodes.push(
        <figure key={`timg-${idx}`} className="my-5 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 shadow-sm">
          <img
            src={tagImg[1]}
            alt="Ảnh minh họa bài viết"
            loading="lazy"
            className="w-full max-h-[460px] object-contain mx-auto bg-slate-950/5 dark:bg-slate-950"
          />
        </figure>
      );
      return;
    }

    // Bare image URL on its own line
    if (/^(https?:\/\/|\/)[^\s]+\.(png|jpe?g|webp|gif|svg)(\?[^\s]*)?$/i.test(line)) {
      nodes.push(
        <figure key={`uimg-${idx}`} className="my-5 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 shadow-sm">
          <img
            src={line}
            alt="Ảnh minh họa"
            loading="lazy"
            className="w-full max-h-[460px] object-contain mx-auto bg-slate-950/5 dark:bg-slate-950"
          />
        </figure>
      );
      return;
    }

    // Headings ## / ###
    if (line.startsWith('## ')) {
      nodes.push(
        <h2
          key={`h2-${idx}`}
          className="text-lg sm:text-xl font-extrabold font-nav text-[var(--primary-color)] pt-3 pb-1 border-b border-slate-200 dark:border-slate-700"
        >
          {line.slice(3)}
        </h2>
      );
      return;
    }
    if (line.startsWith('### ')) {
      nodes.push(
        <h3 key={`h3-${idx}`} className="text-base sm:text-lg font-bold font-nav text-slate-900 dark:text-white pt-2">
          {line.slice(4)}
        </h3>
      );
      return;
    }

    // Blockquote >
    if (line.startsWith('> ')) {
      nodes.push(
        <blockquote
          key={`bq-${idx}`}
          className="my-3 pl-4 pr-3 py-2.5 border-l-4 border-[var(--primary-color)] bg-blue-50/70 dark:bg-blue-950/30 rounded-r-xl text-sm text-slate-700 dark:text-slate-200 italic"
        >
          {line.slice(2)}
        </blockquote>
      );
      return;
    }

    // Bullet points
    if (/^[-•*]\s+/.test(line)) {
      nodes.push(
        <div key={`li-${idx}`} className="flex items-start gap-2.5 pl-2 text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-7">
          <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-[var(--primary-color)] shrink-0" />
          <span>{line.replace(/^[-•*]\s+/, '')}</span>
        </div>
      );
      return;
    }

    nodes.push(
      <p key={`p-${idx}`} className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-7">
        {line}
      </p>
    );
  });

  return nodes;
}

export const NewsPage: React.FC = () => {
  const { id } = useParams();
  const [articles, setArticles] = useState<Article[]>([]);
  const [selected, setSelected] = useState<Article | null>(null);

  useEffect(() => {
    apiFetch<{ articles: Article[] }>('/api/store/news')
      .then((res) => setArticles(res.articles))
      .catch(() => {});

    if (id) {
      apiFetch<{ article: Article }>(`/api/store/news/${id}`)
        .then((res) => setSelected(res.article))
        .catch(() => setSelected(null));
    } else {
      setSelected(null);
    }
  }, [id]);

  if (id && selected) {
    const related = articles.filter((a) => a.id !== selected.id).slice(0, 3);
    return (
      <div className="max-w-4xl mx-auto space-y-6 font-body">
        <Link
          to="/tin-tuc"
          className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--primary-color)] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" /> Quay lại trang Tin tức & Cẩm nang
        </Link>

        <article className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div className="bg-slate-950 flex items-center justify-center">
            <LazyImage src={selected.thumbnail} alt={selected.title} className="h-60 sm:h-80 w-full object-contain" />
          </div>

          <div className="p-6 sm:p-9 space-y-5">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
              <span className="px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 text-[var(--primary-color)] font-bold inline-flex items-center gap-1">
                <Newspaper className="w-3.5 h-3.5" /> BẢN TIN SHOPMINH5
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />{' '}
                {new Date(selected.created_at).toLocaleDateString('vi-VN')}
              </span>
              <span className="inline-flex items-center gap-1">
                <Eye className="w-3.5 h-3.5" /> {selected.views.toLocaleString('vi-VN')} lượt đọc
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold font-nav leading-tight text-slate-900 dark:text-white">
              {selected.title}
            </h1>

            {selected.summary && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border-l-4 border-[var(--primary-color)] text-sm sm:text-base font-semibold text-slate-700 dark:text-slate-200">
                {selected.summary}
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-700 space-y-2">
              {renderRichBody(selected.body)}
            </div>
          </div>
        </article>

        {related.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-nav font-extrabold text-base uppercase text-slate-700 dark:text-slate-200">
              BÀI VIẾT LIÊN QUAN
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {related.map((r) => (
                <Link
                  key={r.id}
                  to={`/tin-tuc/${r.id}`}
                  className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden hover:shadow-md transition"
                >
                  <LazyImage src={r.thumbnail} alt={r.title} className="h-32 w-full object-cover" />
                  <div className="p-3 space-y-1">
                    <h3 className="font-nav font-bold text-xs line-clamp-2">{r.title}</h3>
                    <div className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {new Date(r.created_at).toLocaleDateString('vi-VN')}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  const featured = articles[0];
  const rest = articles.slice(1);

  return (
    <div className="space-y-6 font-body">
      <div className="text-center">
        <h1 className="category-name text-2xl sm:text-3xl font-extrabold font-nav uppercase">
          TIN TỨC & CẨM NANG GAME
        </h1>
        <div className="category-underline" />
      </div>

      {featured && (
        <Link
          to={`/tin-tuc/${featured.id}`}
          className="block bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden hover:shadow-xl transition"
        >
          <div className="grid grid-cols-1 md:grid-cols-12">
            <div className="md:col-span-5 bg-slate-950">
              <LazyImage src={featured.thumbnail} alt={featured.title} className="h-56 md:h-full w-full object-cover" />
            </div>
            <div className="md:col-span-7 p-5 sm:p-7 flex flex-col justify-between space-y-3">
              <div className="space-y-2.5">
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-red-100 text-red-700 text-[11px] font-extrabold uppercase">
                  Tin nổi bật
                </span>
                <h2 className="font-nav font-extrabold text-xl sm:text-2xl text-slate-900 dark:text-white leading-snug">
                  {featured.title}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-3">{featured.summary}</p>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-700">
                <span>{new Date(featured.created_at).toLocaleDateString('vi-VN')}</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--primary-color)]">
                  <Eye className="w-3.5 h-3.5" /> {featured.views} lượt đọc →
                </span>
              </div>
            </div>
          </div>
        </Link>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {rest.map((a) => (
          <Link
            key={a.id}
            to={`/tin-tuc/${a.id}`}
            className="product-card-wrapper border-image-card block"
          >
            <div className="bg-white dark:bg-slate-800 rounded-[12.5px] overflow-hidden h-full flex flex-col">
              <LazyImage src={a.thumbnail} alt={a.title} className="h-44 w-full" />
              <div className="p-4 flex-1 flex flex-col justify-between space-y-2">
                <div>
                  <h2 className="font-nav font-bold text-base line-clamp-2">{a.title}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 line-clamp-3">
                    {a.summary}
                  </p>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-700">
                  <span>{new Date(a.created_at).toLocaleDateString('vi-VN')}</span>
                  <span className="inline-flex items-center gap-1">
                    <Eye className="w-3 h-3" /> {a.views}
                  </span>
                </div>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
};
