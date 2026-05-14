#!/usr/bin/env python3
# -*- coding: utf-8 -*-

import http.server
import json
import os
import sqlite3
import urllib.parse

DATA_FILE = 'questions.json'
DB_FILE = 'quiz.db'

def load_json(filename, default):
    try:
        if os.path.exists(filename):
            with open(filename, 'r', encoding='utf-8') as f:
                return json.load(f)
    except:
        pass
    return default

def save_json(filename, data):
    with open(filename, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

def init_db():
    conn = sqlite3.connect(DB_FILE)
    c = conn.cursor()
    c.execute('''
        CREATE TABLE IF NOT EXISTS answer_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT DEFAULT 'default',
            question_id INTEGER,
            answer TEXT,
            is_correct INTEGER,
            skipped INTEGER DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    c.execute('''
        CREATE TABLE IF NOT EXISTS wrong_questions (
            user_id TEXT DEFAULT 'default',
            question_id INTEGER,
            PRIMARY KEY (user_id, question_id)
        )
    ''')
    conn.commit()
    conn.close()

def get_db_connection():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn

def get_recent_accuracy(user_id='default'):
    conn = get_db_connection()
    c = conn.cursor()
    c.execute('''
        SELECT is_correct FROM answer_history 
        WHERE user_id = ? AND skipped = 0
        ORDER BY created_at DESC LIMIT 20
    ''', (user_id,))
    rows = c.fetchall()
    conn.close()
    
    if not rows:
        return 0
    
    correct = sum(1 for r in rows if r[0] == 1)
    return round((correct / len(rows)) * 100)

def add_history_record(record, user_id='default'):
    conn = get_db_connection()
    c = conn.cursor()
    
    answer = json.dumps(record.get('answer')) if isinstance(record.get('answer'), list) else str(record.get('answer'))
    is_correct = 1 if record.get('correct') else 0 if record.get('correct') is not None else None
    skipped = 1 if record.get('skipped') else 0
    
    c.execute('''
        INSERT INTO answer_history (user_id, question_id, answer, is_correct, skipped)
        VALUES (?, ?, ?, ?, ?)
    ''', (user_id, record.get('question_id'), answer, is_correct, skipped))
    
    if is_correct == 0 and skipped == 0:
        c.execute('''
            INSERT OR IGNORE INTO wrong_questions (user_id, question_id) VALUES (?, ?)
        ''', (user_id, record.get('question_id')))
    elif is_correct == 1:
        c.execute('''
            DELETE FROM wrong_questions WHERE user_id = ? AND question_id = ?
        ''', (user_id, record.get('question_id')))
    
    conn.commit()
    conn.close()

def get_wrong_questions(user_id='default'):
    conn = get_db_connection()
    c = conn.cursor()
    c.execute('SELECT question_id FROM wrong_questions WHERE user_id = ?', (user_id,))
    rows = c.fetchall()
    conn.close()
    return [r[0] for r in rows]

def get_history_stats(user_id='default'):
    conn = get_db_connection()
    c = conn.cursor()
    c.execute('''
        SELECT 
            COUNT(*) as total,
            SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct,
            SUM(CASE WHEN is_correct = 0 THEN 1 ELSE 0 END) as wrong
        FROM answer_history 
        WHERE user_id = ? AND skipped = 0
    ''', (user_id,))
    row = c.fetchone()
    conn.close()
    
    total = row[0] or 0
    correct = row[1] or 0
    wrong = row[2] or 0
    
    accuracy = round((correct / total) * 100) if total > 0 else 0
    return {
        'total': total,
        'correct': correct,
        'wrong': wrong,
        'accuracy': accuracy
    }

def reset_history(user_id='default'):
    conn = get_db_connection()
    c = conn.cursor()
    c.execute('DELETE FROM answer_history WHERE user_id = ?', (user_id,))
    c.execute('DELETE FROM wrong_questions WHERE user_id = ?', (user_id,))
    conn.commit()
    conn.close()

def validate_question(q, index):
    errors = []
    
    stem = q.get('stem') or q.get('question')
    if not stem:
        errors.append(f'缺少题干字段 (stem或question)')
    
    if not q.get('answer'):
        errors.append('缺少answer字段')
    
    q_type = q.get('type', '')
    if q_type in ['single', 'multiple']:
        if not q.get('options') or not isinstance(q['options'], list) or len(q['options']) == 0:
            errors.append('单选/多选题必须包含options列表')
    
    return errors

init_db()
questions = load_json(DATA_FILE, [])

class QuizHandler(http.server.BaseHTTPRequestHandler):
    def send_json(self, data):
        self.send_response(200)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
        self.wfile.write(json.dumps(data, ensure_ascii=False).encode())

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_GET(self):
        global questions
        path_obj = urllib.parse.urlparse(self.path)
        path = path_obj.path
        
        if path == '/':
            self.path = '/index.html'
            path = '/index.html'
        
        if path == '/api/questions':
            self.send_json({'questions': questions})
            return
        
        if path == '/api/history':
            stats = get_history_stats()
            wrong = get_wrong_questions()
            recent_accuracy = get_recent_accuracy()
            self.send_json({
                'stats': stats,
                'wrong': wrong,
                'recent_accuracy': recent_accuracy
            })
            return
        
        if path.startswith('/api'):
            self.send_json({'error': 'Not found'})
            return
        
        try:
            file_path = '.' + path
            if os.path.exists(file_path):
                with open(file_path, 'rb') as f:
                    content = f.read()
                
                content_type = 'text/html'
                if file_path.endswith('.css'):
                    content_type = 'text/css'
                elif file_path.endswith('.js'):
                    content_type = 'application/javascript'
                elif file_path.endswith('.json'):
                    content_type = 'application/json'
                
                self.send_response(200)
                self.send_header('Content-Type', content_type + '; charset=utf-8')
                self.end_headers()
                self.wfile.write(content)
            else:
                self.send_response(404)
                self.end_headers()
                self.wfile.write(b'404 Not Found')
        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def do_POST(self):
        global questions
        path_obj = urllib.parse.urlparse(self.path)
        path = path_obj.path
        
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode())
        except:
            data = {}
        
        if path == '/api/questions/add':
            new_questions = data.get('questions', [])
            imported = []
            skipped = []
            
            for idx, q in enumerate(new_questions):
                errors = validate_question(q, idx)
                if errors:
                    skipped.append({
                        'index': idx,
                        'question': q,
                        'reasons': errors
                    })
                else:
                    if 'stem' not in q and 'question' in q:
                        q['stem'] = q['question']
                    imported.append(q)
            
            questions.extend(imported)
            save_json(DATA_FILE, questions)
            
            self.send_json({
                'success': True,
                'imported_count': len(imported),
                'skipped_count': len(skipped),
                'skipped': skipped,
                'total_count': len(questions)
            })
            return
        
        if path == '/api/history/add':
            record = data.get('record')
            if record:
                add_history_record(record)
            self.send_json({'success': True})
            return
        
        if path == '/api/history/reset':
            reset_history()
            self.send_json({'success': True})
            return
        
        if path == '/api/questions/clear':
            questions = []
            save_json(DATA_FILE, questions)
            self.send_json({'success': True})
            return
        
        self.send_json({'error': 'Not found'})

def run(server_class=http.server.HTTPServer, handler_class=QuizHandler, port=8080):
    server_address = ('', port)
    httpd = server_class(server_address, handler_class)
    print(f'Server running at http://localhost:{port}')
    print('Press Ctrl+C to stop')
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print('\nServer stopped')

if __name__ == '__main__':
    run()
