from fastapi import FastAPI
from pydantic import BaseModel
from typing import List, Optional
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
app=FastAPI(title='LearnSphere Recommendation API',version='1.0.0')
courses=pd.DataFrame(columns=['id','title','desc','tags','skills']); events=pd.DataFrame(columns=['user_id','course_id','event'])
class LoadPayload(BaseModel): courses:List[dict]; events:List[dict]=[]
class SkillPayload(BaseModel): user_skills:List[str]; target_skills:List[str]; k:int=10
def text(row): return ' '.join([str(row.get('title','')),str(row.get('desc','')), ' '.join(row.get('tags',[]) if isinstance(row.get('tags',[]),list) else [str(row.get('tags',''))]),' '.join(row.get('skills',[]) if isinstance(row.get('skills',[]),list) else [])])
def similar_ids(seed,k=10):
 if courses.empty:return []
 if seed not in courses.id.values:return courses.id.head(k).tolist()
 docs=[text(r) for r in courses.to_dict('records')]; X=TfidfVectorizer(stop_words='english',ngram_range=(1,2)).fit_transform(docs); ix=courses.index[courses.id==seed][0]; scores=cosine_similarity(X[ix],X).ravel(); order=scores.argsort()[::-1]; return [courses.iloc[i].id for i in order if courses.iloc[i].id!=seed][:k]
@app.get('/')
def health():return {'ok':True,'service':'recommendation-api','courses':len(courses),'events':len(events)}
@app.post('/_load')
def load(p:LoadPayload):
 global courses,events
 courses=pd.DataFrame(p.courses);events=pd.DataFrame(p.events);return {'ok':True,'courses':len(courses),'events':len(events)}
@app.get('/recommend/similar')
def recommend_similar(course_id:str,k:int=10):return {'items':similar_ids(course_id,k)}
@app.get('/recommend/user')
def recommend_user(user_id:str,k:int=10):
 if courses.empty:return {'items':[]}
 history=[]
 if not events.empty and 'user_id' in events:history=events[events.user_id==user_id].course_id.astype(str).tolist()
 if not history:return {'items':courses[~courses.id.isin(history)].head(k).id.tolist()}
 scores={}
 for cid in set(history):
  for other in similar_ids(cid,30):scores[other]=scores.get(other,0)+1
 # Co-enrollment signal: users with overlapping course history contribute candidates.
 if not events.empty and {'user_id','course_id'}.issubset(events.columns):
  peers=events[events.course_id.isin(history)].user_id.unique(); peer_courses=events[events.user_id.isin(peers)].course_id.value_counts()
  for cid,n in peer_courses.items():scores[cid]=scores.get(cid,0)+int(n)*0.5
 for cid in history:scores.pop(cid,None)
 ranked=[x for x,_ in sorted(scores.items(),key=lambda z:z[1],reverse=True) if x in set(courses.id)]
 if len(ranked)<k:ranked+= [x for x in courses.id.tolist() if x not in set(history+ranked)]
 return {'items':ranked[:k]}
@app.post('/recommend/skillgap')
def skill_gap(p:SkillPayload):
 missing=set(x.lower() for x in p.target_skills)-set(x.lower() for x in p.user_skills)
 if courses.empty:return {'missing_skills':sorted(missing),'items':[]}
 def covers(row):return bool(missing.intersection(x.lower() for x in (row.get('tags',[]) or [])))
 matches=courses[courses.apply(covers,axis=1)];return {'missing_skills':sorted(missing),'items':matches.id.head(p.k).tolist()}
