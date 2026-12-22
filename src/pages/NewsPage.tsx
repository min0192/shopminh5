import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Eye, Calendar } from 'lucide-react';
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

export const NewsPage: React.FC = () => {
  const { id } = useParams();
  const [articles, setArticles] = useState<Article[]>([]);
  const [selected, setSelected] = useState<Article | null>(null);

  useEffect(() => {
    if (id) {
      apiFetch<{ article: Article }>(`/api/store/news/${id}`)
        .then((res) => setSelected(res.article))
        .catch(() => setSelected(null));
    } else {
      setSelected(null);
      apiFetch<{ articles: Article[] }>('/api/store/news')
        .then((res) => setArticles(res.articles))
        .catch(() => {});
    }
  }, [id]);

  if (id && selected) {
    return (
      <div className="max-w-3xl mx-auto space-y-5 font-body">
        <Link
          to="/tin-tuc"
          className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--primary-color)]"
        >
          <ArrowLeft className="w-4 h-4" /> Danh sách tin tức
        </Link>
        <article className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
          <LazyImage src={selected.thumbnail} alt={selected.title} className="h-56 sm:h-72 w-full" />
          <div className="p-6 sm:p-8 space-y-4">
            <h1 className="text-2xl sm:text-3xl font-extrabold font-nav">{selected.title}</h1>
            <div className="flex items-center gap-4 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" /> {selected.created_at}
              </span>
              <span className="inline-flex items-center gap-1">
                <Eye className="w-3.5 h-3.5" /> {selected.views} lượt xem
              </span>
            </div>
            <div className="text-sm sm:text-base leading-relaxed whitespace-pre-line text-slate-700 dark:text-slate-200 pt-2 border-t border-slate-100 dark:border-slate-700">
              {selected.body}
            </div>
          </div>
        </article>
      </div>
    );
  }

  return (
    <div className="space-y-6 font-body">
      <div className="text-center">
        <h1 className="category-name text-2xl sm:text-3xl font-extrabold font-nav uppercase">
          TIN TỨC & HƯỚNG DẪN
        </h1>
        <div className="category-underline" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {articles.map((a) => (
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
                  <span>{a.created_at}</span>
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
